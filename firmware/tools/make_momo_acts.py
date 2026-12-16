# Momo storyboard PNGs -> 410x502 RGB565 (little-endian) SD files for the
# bracelet. Run from the repo root: python3 firmware/tools/make_momo_acts.py
# Copy public/story/watch-kit/wayhome/momo/ to the SD card as /wayhome/momo/.
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
src='firmware/tools/momo-storyboard/'
# The storyboard frames are drawn smaller, so they are enlarged to fill the screen
# (sides cropped) instead of leaving empty space above Momo's head.
FILL_HEIGHT={'01-calling-lift':470,'02-calling-call':470,'03-calling-listen':470,'04-shake-sway':470,'05-shake-wobble':470,'06-shake-settle':470}
names=['01-calling-lift','02-calling-call','03-calling-listen','04-shake-sway','05-shake-wobble','06-shake-settle']
for i,n in enumerate(names,1):
    im=Image.open(src+n+'.png').convert('RGB')
    w,h=im.size
    a=np.array(im).astype(np.float32)
    bg=np.median(np.concatenate([a[18:40,20:120].reshape(-1,3),a[18:40,w-120:w-20].reshape(-1,3)]),0)
    nh=FILL_HEIGHT.get(n,round(h*410/w))
    W=max(410,round(w*nh/h))
    fr=im.resize((W,nh),Image.LANCZOS)
    # mask: rounded card, inset, feathered; open at the bottom edge (body runs off)
    m=Image.new('L',(W,nh),0); d=ImageDraw.Draw(m)
    t0=4 if n in FILL_HEIGHT else 16
    d.rounded_rectangle((16,t0,W-17,nh+80),62,fill=255)
    m=m.filter(ImageFilter.GaussianBlur(9))
    cx=(W-410)//2
    fr=fr.crop((cx,0,cx+410,nh)); m=m.crop((cx,0,cx+410,nh))
    mk=np.array(m).astype(np.float32)/255
    ramp=np.clip((np.arange(nh)-6)/16,0,1)[:,None] if n in FILL_HEIGHT else np.clip((np.arange(nh)-14)/40,0,1)[:,None]
    mk=np.minimum(mk,ramp)
    # bottom corners: keep body, but fade the cream corner pixels to bg
    f=np.array(fr).astype(np.float32)
    cream=(f.sum(2)>540)
    yy,xx=np.mgrid[0:nh,0:410]
    corner=(yy>nh-80)&((xx<80)|(xx>329))
    mk[cream&corner]=0
    plate=np.ones((502,410,3),np.float32)*bg
    top=502-nh
    region=plate[top:]
    region[:]=f*mk[...,None]+region*(1-mk[...,None])
    out=plate.clip(0,255).astype(np.uint8)
    Image.fromarray(out).save(f'/tmp/momo-act-{i}.png')
    r=out[:,:,0].astype(np.uint16)>>3; g=out[:,:,1].astype(np.uint16)>>2; b=out[:,:,2].astype(np.uint16)>>3
    (r<<11|g<<5|b).astype('<u2').tofile(f'public/story/watch-kit/wayhome/momo/act-{i}.raw')
