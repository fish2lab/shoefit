"""WBDS v5, Fukuchi et al. CC BY 4.0. See THIRD_PARTY.md."""
import json, sys
from pathlib import Path
import numpy as np

base = Path(sys.argv[1])
def table(suffix):
    path = base / ('WBDS40walkT05' + suffix + '.txt')
    return dict(zip(path.open().readline().split(), np.loadtxt(path, skiprows=1).T))

m, g = table('mkr'), table('grf')
pelvis = {k: np.mean([m[s+'.'+n+k] for s in 'RL' for n in ('ASIS','PSIS')], axis=0)
          for k in 'XZ'}
p = np.arange(100)/100
cycles, periods, stances = [], [], []
for side, plate, sign in [('R','2',1),('L','1',-1)]:
    force = np.convolve(g['Fy'+plate], np.ones(9)/9, 'same')
    edges = np.diff((force > 50).astype(int))
    starts, ends = [np.flatnonzero(edges == e)/300 for e in (1,-1)]
    for start, stop in zip(starts, starts[1:]):
        duration = stop-start
        off = ends[(ends>start)&(ends<stop)]
        if not .78 < duration < 1.1 or len(off)!=1:
            continue
        stances.append((off[0]-start)/duration)
        periods.append(duration)
        t = start + duration*p
        def mark(n):
            return np.array([np.interp(t,m['Time'],m[side+'.'+n+k]-pelvis.get(k,0)) for k in 'XYZ'])/1000
        heel, toe = mark('Heel'), mark('MT1')
        def tilt(v):
            return np.degrees(np.arctan2(v[0], v[1]))
        pitch = tilt(np.array([heel[1]-toe[1], np.hypot(*(toe-heel)[[0,2]])]))
        flat = slice(16,29)
        pitch -= pitch[flat].mean()
        a = np.radians(pitch)
        h = heel[1]-heel[1,flat].mean()*np.cos(a)
        cycles.append(dict(pitch=pitch,x=heel[0],z=sign*heel[2],
            clear=h-np.maximum(0,.174*np.sin(a)),shank=tilt(mark('Knee')-mark('Ankle')),
            thigh=tilt(mark('GTR')-mark('Knee')),grf=np.interp(t,np.arange(len(force))/300,force)))
out = {}
for k in cycles[0]:
    spectrum = np.fft.rfft(np.nanmean([c[k] for c in cycles],axis=0))
    spectrum[10:] = 0
    y = np.fft.irfft(spectrum)
    if k=='z': y-=y.mean()
    if k=='grf': y=np.clip(y/y.max(),0,1)
    out[k]=y.round(6).tolist()
    print(k,y[::10].round(3))
print(len(cycles), np.mean(stances),np.mean(periods))
Path(sys.argv[2]).write_text('// WBDS40walkT05 · Fukuchi et al. CC BY 4.0 · tools/bake_gait.py\n'
    f'export const STANCE = {np.mean(stances):.5f}, PERIOD = {np.mean(periods):.5f};\n'
    'export const GAIT = '+json.dumps(out,allow_nan=False)+';\n')
