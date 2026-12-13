/** Fixed stage dialogue is recorded once, then played locally in every browser. */
export const stageLines = {
  hello:
    "Oh, hello, it's lovely to hear from you. How has your afternoon been? I'd love to keep you company for a little while.",
  pulse:
    "I'm glad you're enjoying your walk, and your heartbeat is looking steady while you're in your familiar area, so we can just take our time and enjoy being out together.",
  breathe:
    "We can take a slow breath together whenever you like, and there's no need to hurry because I'm happy to stay here with you.",
  goodbye:
    "Whenever you'd like a little company, just press the button and we can pick up our conversation again.",
  boundary:
    "It looks like we've wandered a little beyond your familiar area, so let's take a moment and head back the way we came, and I'll keep you company as we go.",
  check:
    "We can head back towards your familiar area together, and if you're unsure which way to go, I'll help you ask your caregiver.",
  concern:
    "I'm noticing a change in your heartbeat and the way you're moving, so let's pause while you get your bearings, and if you'd like me to call your caregiver, just hold the side button.",
  sos: "Calling your caregiver.",
  // Stage script v3 (docs/scripts/stage-script-v3.md): Momo's only lines.
  okay: "Are you okay?",
  dinner: "It's almost dinner time. Would you like help getting home?",
  blueGate: "Walk to the blue gate, then turn left.",
  // Added for the demo (not in script v3): she hears that help is coming.
  police: "Sam is calling the police for you. Stay by the blue gate. Help is coming.",
  connected:
    "I've reached your caregiver, and I'll stay with you while we look for a familiar place to head towards together.",
} as const;
