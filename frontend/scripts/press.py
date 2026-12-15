"""Reproduce the original sleeve and PWA assets: python scripts/press.py (Pillow, numpy)."""
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

out=Path(__file__).resolve().parent.parent/"public"
out.mkdir(exist_ok=True)
rng=np.random.default_rng(11478)
n=1200
y,x=np.mgrid[0:n,0:n]/n

def field(w,h):
    return np.asarray(Image.fromarray(rng.normal(size=(h,w)).astype("float32")).resize((n,n),Image.Resampling.BICUBIC))

def save(name, pixels, quality=90):
    Image.fromarray(np.clip(pixels,0,255).astype("uint8")).save(out/name,quality=quality)

def symbol(draw,cx,cy,w,color):
    for i in [-1,0,1]:
        pts=[]
        for t in np.linspace(0,2*np.pi,100):
            pts.append((cx+w*(.32*np.cos(t)+i*.19),cy+w*(.12*np.sin(t)-.32*np.cos(t)+i*.03)))
        draw.polygon(pts,fill=color)

# Ink on warm textured stock. Each ridge is a fractional-noise silhouette,
# with a downhill displacement field to give the slopes etched highlights.
cream=np.array([255,235,195])
sky=np.array([250,65,24])+y[:,:,None]*[20,125,23]
r=np.hypot(x-.54,y-.385)
sky[r<.219]=cream
for i in range(4):
    sky[np.abs(r-.247-i*.025)<.00085]=[255,211,148]
ink=sky.copy()
profiles=[
  [.41,.46,.42,.53,.48,.46,.51,.44,.43,.49,.44],
  [.45,.43,.5,.49,.54,.56,.54,.46,.39,.34,.31],
  [.31,.37,.42,.5,.49,.57,.59,.58,.55,.49,.47],
  [.59,.55,.6,.63,.64,.61,.59,.51,.52,.46,.41],
  [.46,.52,.55,.57,.63,.65,.71,.69,.66,.65,.61],
  [.76,.73,.73,.77,.74,.68,.66,.6,.58,.54,.5],
  [.55,.62,.66,.67,.72,.74,.78,.77,.8,.77,.73],
  [.83,.85,.82,.82,.8,.77,.75,.69,.67,.65,.59],
  [.66,.7,.75,.79,.8,.85,.83,.86,.85,.84,.82],
]
colors=[[246,119,53],[226,82,35],[196,61,30],[149,48,26],[107,36,23],[72,26,20],[43,24,21],[23,20,20],[16,16,17]]
cloud=field(5,25)*.6+field(13,76)*.3+field(43,180)*.15
for i,profile in enumerate(profiles):
    line=np.interp(x[0],np.linspace(0,1,len(profile)),profile)
    for j in [12,25,50,100,200,400,800]:
        line+=np.interp(x[0],np.linspace(0,1,j),rng.normal(size=j))*.018*(12/j)**.62
    depth=y-line
    warp=x+depth*(.42 if i%2==0 else -.42)+.008*field(28,10)+.002*field(130,45)
    light=np.interp(warp,x[0],np.gradient(line)*n)
    shade=np.maximum(0,light*(-1 if i%2==0 else 1)+cloud*.9)*np.exp(-np.maximum(0,depth)*14)
    haze=np.clip((depth*4+.09*cloud),0,.6)
    face=colors[i]+(shade*.25+haze)[:,:,None]*[82,52,24]*(1-i/9)
    ink[depth>0]=face[depth>0]
ink+=((rng.normal(size=x.shape)*14+field(560,560)*5+field(80,80)*2)*(1-.53*y))[:,:,None]
paper=Image.fromarray(np.clip(ink,0,255).astype("uint8"))
draw=ImageDraw.Draw(paper)
white=(249,233,206)
symbol(draw,97,1106,105,white)
pos=991
while pos<1145:
    width=int(rng.integers(1,7))
    draw.rectangle((pos,1083,pos+width,1130),fill=white)
    pos+=width+int(rng.integers(3,8))
paper.save(out/"sleeve.webp",quality=92)

# Pressed vinyl: fine grooves, lead-ins, runout bands and reflected light.
r=np.hypot(x-.5,y-.5)*2
a=np.arctan2(y-.5,x-.5)
shine=np.abs(np.cos(a+1.07))**12*.85+np.abs(np.cos(a-.38))**32*.32
bands=np.interp(r,np.linspace(0,1,320),rng.normal(1,.12,320))
groove=(np.sin(r*1230)*.22+np.sin(r*795)*.12+1)*bands
v=9+8*groove+(12+64*shine)*groove
for radius in [.47,.575,.75,.89,.965]:
    v[np.abs(r-radius)<.004]*=.45
    v[np.abs(r-radius-.005)<.0015]*=1.75
edge=(r>.98)|(r<.45)
v[edge]=(13+shine*40)[edge]
v[(r>.991)&(r<.996)]+=32
vinyl=v[:,:,None]*[.98,.99,1.03]
vinyl[r<.332]=[245,78,32]
for radius in [.32,.305,.135,.128,.09]:
    vinyl[abs(r-radius)<.002]=[39,25,21]
vinyl[r<.021]=[10,11,12]
vinyl+=rng.normal(size=x.shape)[:,:,None]*2.5
save("disc.webp",vinyl,94)
save("grain.png",rng.normal(125,45,(180,180)))
# Cream mark on orange — black-on-orange vanishes on iOS 18+ dark home
# screens (system extracts the glyph onto a black tile). Light mark survives.
for size in [180,192,512]:
    icon=Image.new("RGB",(1024,1024),(255,94,46))
    symbol(ImageDraw.Draw(icon),512,512,680,(249,233,206))
    icon.resize((size,size),Image.Resampling.LANCZOS).save(out/f"icon-{size}.png")
