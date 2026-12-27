"""Re-cut the 01 pleats, hem tapes and inner waistband to the fitted figure."""
import numpy as np
from garment_mesh import Fabric,ang,ease,radial

green=np.array([.0125,.0345,.028])
gold=np.array([.88,.62,.263])

def refine_skirt(items):
    # The old hand, belt and thigh masks were cut through the same skirt.
    # Reconstruct the full perimeter using the measured radii of that scan.
    steps=np.array([
        [0.,-.054,.46],[.012,-.011,.74],[.046,.008,.95],[.16,.02,1.],
        [.37,.04,.996],[.60,.036,.98],[.82,.024,.96],[.936,.009,.95],
        [.972,-.016,.87],[.979,-.089,.70],[.966,-.224,.47],[.976,-.293,.38],
        [.997,-.304,.34],[1.013,-.26,.43],[.993,-.135,.54]])
    count=24
    phase,fold,shade=np.tile(steps,(count,1)).T
    part=np.repeat(np.arange(count),len(steps))
    a=(part+phase-.49)*2*np.pi/count
    hem=70.63-1.32*np.cos(a)+.23*np.cos(3*a+.53)+.11*np.sin(a*5.)
    def panel(y,extra=0.):
        def curve(values):
            return np.interp(y,[69,73,78,82,86,90,94,98,100,101.8],values)
        rx=curve([22.41,21.73,20.76,19.82,18.87,17.81,16.69,15.30,14.46,13.41])
        rz=curve([15.74,15.2,14.64,14.11,13.56,12.92,12.11,11.02,10.44,9.86])
        z=curve([-.48,-.21,.13,.45,.74,1.10,1.52,2.21,2.65,2.94])
        t=np.clip((100-y)/30,0.,1.)
        wav=.007*t*np.sin(5*a)+.009*np.cos(3*a+.25)*t
        r=fold*(.67+.60*t)+extra+.135*t*np.sin(3*a+t*.6)
        return radial(.10*t,y,z,rx+r,rz+r,a+wav)
    shell=Fabric()
    p=[];c=[]
    def row(h,rad,gain):
        p.append(panel(h,rad))
        c.append(green*(gain*shade*(1.-.029*np.sin(2.4*part)))[:,None])
    for y,r,g in [(1.12,-.39,.46),(.22,-.37,.52),(.046,-.32,.58),(-.021,-.19,.69),(-.01,-.073,.86),(.067,-.01,.96),(.19,0.,1.)]:
        row(hem+y,r,g)
    for h in [.34,1.,2.03,2.21,2.65,2.89,3.12,3.51,3.72,4.11]:
        row(hem+h,0.,.94 if h in (2.21,2.89,3.72) else 1.)
    for t in np.linspace(.025,1.,30):
        y=(hem+4.11)*(1.-t)+t*101.6
        row(y,0.,1.-.13*ease(98.8,100.3,y))
    shell.loft(p,c)
    shell.assign(items['SM_Skirt'])
    # Two actual satin tapes, with rolled sides. They follow each pleat
    # rather than relying on thresholds in a compressed colour texture.
    piping=Fabric()
    for start in (2.29,3.17):
        p=[];c=[]
        for dy,dr,gain in [(.0,-.025,.51),(.0,.032,.65),(.053,.063,.93),(.137,.069,1.1),(.32,.064,1.),(.4,.054,.89),(.446,.022,.72),(.446,-.029,.5)]:
            p.append(panel(hem+start+dy,dr))
            c.append(gold*(shade*gain)[:,None])
        piping.loft(p,c,True)
    piping.assign(items['SM_Detail_20'],.36)
    a=ang(144)
    liner=Fabric()
    p=[];c=[]
    for y,d,k in [(99.,-.52,.6),(99.37,-.16,.73),(100.,-.1,.95),(101.42,-.02,1.),
                  (103.,-.07,.94),(104.67,-.39,.63),(104.76,-.61,.68),(104.4,-.82,.53)]:
        rx=14.43-.494*(y-100)
        rz=10.49-.22*(y-100)
        p.append(radial(.06,y,2.66+.074*(y-100),rx+d,rz+d,a))
        c.append(green*k)
    liner.loft(p,c,True)
    liner.assign(items['SM_Belt'])
