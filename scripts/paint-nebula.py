"""Render the original cloud plate used behind Side D. Requires Pillow and NumPy."""
from pathlib import Path
import numpy as np
from PIL import Image

WIDTH, HEIGHT = 1680, 1050
rng = np.random.default_rng(1084)
y, x = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)
x /= WIDTH
y /= HEIGHT

def noise(freq):
    cols = max(3, round(freq))
    rows = max(3, round(freq * HEIGHT / WIDTH))
    grid = rng.integers(0, 256, (rows, cols), dtype=np.uint8)
    return np.asarray(Image.fromarray(grid).resize((WIDTH, HEIGHT), Image.Resampling.BICUBIC), dtype=np.float32) / 255

def fbm():
    return sum(noise(f) * a for f, a in [(7,.36),(17,.25),(38,.16),(79,.10),(171,.07),(365,.04),(780,.02)])

cloud, dust, warp = fbm(), fbm(), fbm()
# An irregular, sweeping emission front with cold shadow pockets and a warm rim.
axis = y - (.78 - .57*x + .095*np.sin(x*8.4)) + (warp-.5)*.62
body = np.exp(-(axis/.21)**2)
ridge = np.exp(-((axis + .055 + (dust-.5)*.20)/.049)**2)
far = np.exp(-((axis-.29)/.22)**2)
wisps = np.clip((cloud-.25)*2.65,0,1.4)**2.1
filaments = np.exp(-((dust-.53 + axis*.3)/.07)**2)
shadow = np.clip((dust-.34)*2.5,.12,1)
cyan = np.clip(.52+.49*np.sin(x*9.8+1),0,1)
warm = np.exp(-((x-.69)/.22)**2)
rgb = np.zeros((HEIGHT, WIDTH, 3), dtype=np.float32) + [6,8,24]
rgb += (body*wisps*shadow)[:,:,None]*np.array([62,45,116])
rgb += (far*wisps*.72)[:,:,None]*np.array([28,42,77])
for shade, power in [([49,123,159],cyan),([160,76,137],1-cyan),([185,119,64],warm)]:
    rgb += (ridge*(.21+filaments*.6)*wisps*power)[:,:,None]*shade
rgb += rng.normal(0,1.2,(HEIGHT,WIDTH,1))
img = Image.fromarray(np.uint8(np.clip(rgb,0,255)))
img.save(Path(__file__).resolve().parents[1] / 'public' / 'goodbye-nebula.webp', quality=89, method=6)

# A tilted gas giant lit from the upper left. Paint in spherical coordinates
# so belts wrap over the limb, and fade the night side into violet.
size = 640
v, u = (np.mgrid[0:size, 0:size].astype(np.float32) + .5) * (2/size) - 1
radius = np.hypot(u,v)
z = np.sqrt(np.maximum(0,1-radius**2))
# Camera roll and elevation match orbit-camera.js; shadow rays share the
# upper-left key light used for the bands. Intersect each ray with the ring.
roll = np.deg2rad(-23)
elevation = .715
normal = np.array([np.sin(roll)*np.sqrt(1-elevation**2),
                   -np.cos(roll)*np.sqrt(1-elevation**2), elevation])
lat = normal[0]*u + normal[1]*v + normal[2]*z
lon = np.arctan2(u, z)
eddies = np.asarray(Image.fromarray(np.float32(cloud)).resize((size,size)))
belt = lat*32 + np.sin(lon*4 + lat*7)*.72 + (eddies-.5)*2.2
disturb = .5+.5*np.sin(belt + .64*np.sin(2.3*belt))
fine = .5+.5*np.sin(belt*4 + eddies*5)
light = np.maximum(0,-u*.7-v*.62+z*.17)
base = np.array([109,70,133])+disturb[:,:,None]*[107,54,22]+fine[:,:,None]*[13,14,11]
color = np.array([24,17,58]) + base*(.10+.99*light**.68)[:,:,None]
rim = (1-z)**4 * (.3 + .7*np.maximum(0,-v))
color += rim[:,:,None]*[85,87,122]
sun = np.array([-.70,-.62,.17])
travel = -lat / np.dot(normal,sun)
ring_r = .355*np.sqrt((u+travel*sun[0])**2+(v+travel*sun[1])**2+(z+travel*sun[2])**2)
def edge(a,b,x):
    t = np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)
shadow = np.zeros_like(z)
for inner, outer, opacity in [(.39,.46,.20),(.51,.65,.22),(.65,.81,.43),(.82,.90,.24)]:
    shadow += opacity * edge(inner-.008,inner+.008,ring_r) * (1-edge(outer-.008,outer+.008,ring_r))
color *= (1-shadow*edge(0,.06,travel))[:,:,None]
alpha = np.clip((1-radius)*size,0,1)*255
Image.fromarray(np.uint8(np.dstack((np.clip(color,0,255),alpha)))).save(
    Path(__file__).resolve().parents[1] / 'public' / 'goodbye-planet.webp', quality=91)
