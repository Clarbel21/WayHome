"""Generate a local Microsoft Jenny voice library and Rhubarb lip-sync cues.
Run with: uv run --with edge-tts python scripts/generate-presentation-voice.py
Requires ffmpeg and RHUBARB_BIN pointing to the unpacked official Rhubarb CLI.
Only fixed, fictional prototype dialogue is sent to the synthesis service.
"""
import asyncio, hashlib, json, os, re, subprocess
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/story/voice'
WORK = Path(os.environ.get('VOICE_WORK_DIR', ROOT / 'node_modules/.cache/wayhome-voice'))
RHUBARB = os.environ['RHUBARB_BIN']
VOICE = 'en-US-JennyNeural'
RATE = '-5%'
# This library is intentionally one fixed voice. Clear audio/build outputs before
# changing VOICE or RATE; existing recordings are reused by their dialogue hash.

def fixed_lines():
    lines = set()
    for name in ['voiceScript.ts', 'voiceModel.ts']:
        text = (ROOT / 'src/presentation' / name).read_text()
        for match in re.finditer(r'"((?:[^"\\]|\\.)*)"', text):
            try: line = json.loads('"' + match.group(1) + '"')
            except json.JSONDecodeError: continue
            if (name == 'voiceScript.ts' or len(line) > 42) and ' ' in line and line[-1:] in '.?!' and 'Fictional generated' not in line:
                lines.add(line)
    places = [
        ('Community garden', 'Look for the green arch with flowers over the gate.', 'Walk toward the green garden gate.'),
        ('Neighborhood bakery', 'Look for the red-and-white striped awning and the peach door.', 'Continue to the bakery with the peach door.'),
        ('Local library', 'Look for the white columns and wide stone steps.', 'Turn toward the library entrance.'),
        ('Home', 'Look for the blue gate and the red roof.', 'Your front door is just ahead. Welcome home.'),
        ('the little stone church', 'Look for the square bell tower and the green arched door.', "Follow the pedestrian path toward the church's green entrance. Stop at the entrance and wait for your caregiver."),
    ]
    for name, recognition, instruction in places:
        spoken_name = 'your home' if name == 'Home' else name if name.startswith('the ') else 'the ' + name.lower()
        detail = recognition.removeprefix('Look for ').removesuffix('.')
        lines.add(f"Can you see {spoken_name}? You'll recognize it by {detail}, and when you spot it, just press the button to let me know.")
        instruction = instruction.removesuffix('. Welcome home.').removesuffix('.')
        lines.add(f"That's the one, {instruction[0].lower() + instruction[1:]}, and when you arrive, press the button again so I know you're there with me.")
    lines.add("Hello, it's Sprout, and I'm happy to keep you company. How are you feeling today?")
    lines.update([
        "Go straight to the garden gate.",
        "Turn left toward the bakery.",
        "Go straight to the blue gate.",
    ])
    return sorted(lines)

async def generate(text, semaphore):
    key = hashlib.sha256(text.encode()).hexdigest()[:16]
    mp3 = OUT / f'{key}.mp3'; wav = WORK / f'{key}.wav'
    dialog = WORK / f'{key}.txt'; mouth = WORK / f'{key}.json'
    async with semaphore:
        if not mp3.exists() or mp3.stat().st_size < 100:
            for attempt in range(3):
                try:
                    await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(mp3))
                    break
                except Exception:
                    if attempt == 2: raise
                    await asyncio.sleep(1 + attempt)
        if not mouth.exists():
            await asyncio.to_thread(subprocess.run, ['ffmpeg','-v','error','-y','-i',str(mp3),'-ar','16000','-ac','1',str(wav)], check=True)
            dialog.write_text(text)
            await asyncio.to_thread(subprocess.run, [RHUBARB,'-f','json','-d',str(dialog),'-o',str(mouth),str(wav)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cues = json.loads(mouth.read_text())
        print(f'{key} {cues["metadata"]["duration"]:.2f}s', flush=True)
        return {'text': text, 'file': f'{key}.mp3', 'duration': cues['metadata']['duration'], 'mouthCues': cues['mouthCues']}

async def main():
    OUT.mkdir(parents=True,exist_ok=True); WORK.mkdir(parents=True,exist_ok=True)
    sem = asyncio.Semaphore(2)
    entries = await asyncio.gather(*(generate(line, sem) for line in fixed_lines()))
    result = {'voice':VOICE,'rate':RATE,'provider':'Microsoft Edge online TTS via edge-tts; fixed recordings','lipSync':'Rhubarb Lip Sync 1.14.0; audio-derived mouth cues','clips':entries}
    (ROOT/'src/presentation/voice-catalog.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
    print(f'Saved {len(entries)} recorded lines', flush=True)

if __name__ == '__main__': asyncio.run(main())
