"""Unevenly spaced gesture keys. Seconds, value, optional tangent per second."""
from bisect import bisect_right


def curve(t,*keys):
    """Monotone cubic through authored accents, clamped at a resting end."""
    if t<=keys[0][0]:
        return keys[0][1]
    if t>=keys[-1][0]:
        return keys[-1][1]
    i=bisect_right(keys,(t,float('inf')))-1
    def speed(j):
        if len(keys[j])>2:
            return keys[j][2]
        if j==0 or j==len(keys)-1:
            return 0.
        a,b,c=keys[j-1:j+2]
        u=(b[1]-a[1])/(b[0]-a[0])
        v=(c[1]-b[1])/(c[0]-b[0])
        return 2*u*v/(u+v) if u*v>0. else 0.
    a,b=keys[i:i+2]
    length=b[0]-a[0]
    x=(t-a[0])/length
    return ((1-x)**2*((1+2*x)*a[1]+x*length*speed(i))+
            x*x*((3-2*x)*b[1]-(1-x)*length*speed(i+1)))


def look(t):
    return curve(t,(0,0),(.33,-.034),(.89,.55),(1.44,1.028),(1.83,.985),
                 (2.35,.81),(3.24,-.072),(4.20,-.986),(4.53,-1.01),
                 (5.08,-.87),(5.8,-.175),(6.12,0))


def transfer(t):
    # A longer stay over one foot, a slightly quicker recovery on the other.
    return curve(t,(0,0,1.08),(.63,.73),(1.26,1.),(1.74,.948),(2.28,.69),
                 (3.16,-.31),(4.22,-.946),(4.61,-.91),(5.13,-.76),(6.,0,1.08))


def raise_arm(t):
    # Use one timing path for flexion and reach. At release the fingertips
    # leave first, then the elbow unwinds. No stop mid-arc.
    return curve(t,(0,0),(.20,.078),(.46,.41),(.91,.925),(1.26,1.214),
                 (1.48,1.452),(1.79,1.79),(2.57,2.57),(2.86,2.92),
                 (3.31,3.47),(3.86,3.979),(4.22,4.29),(4.4,4.4))
