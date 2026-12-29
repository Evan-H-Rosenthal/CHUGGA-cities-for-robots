"""TASK-007. Run in Blender's Text Editor or with Python 3 and a new output folder."""

import json
from math import cos, pi, sin
from pathlib import Path
from random import Random
from struct import pack


# Z is up. Names and sRGB swatches are shared by every mesh.
PALETTE = {
    "enamel": "255157", "rim": "406b6d", "iron": "233739", "black": "152b30",
    "honey": "dda05e", "oak": "c48145", "cedar": "b66838",
    "brass": "e3ac55", "reflector": "ffe5a5", "opal": "fff6d9",
    "bark": "71412a", "ridge": "93593a", "furrow": "553726",
    "pine": "416551", "jade": "487d56", "leaf": "629453",
    "lime": "83ad56", "tips": "a5be61", "sage": "789f50",
    "sand": "ead6b5", "ashlar": "f6e8d0", "sill": "baa790", "clay": "b75b3e",
    "sea": "46797b",
    "teal": "176260", "trim": "27827b", "recess": "193f43",
    "walk": "cdc8bb", "slab": "d7d1c3", "curb": "b3b1a8",
    "asphalt": "757b7b", "soil": "77543d", "edge": "596662",
}


def linear(rgb):
    def channel(i):
        c = int(rgb[i:i + 2], 16) / 255
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return [channel(i) for i in (0, 2, 4)]


class Model:
    def __init__(self, name, location):
        self.name = name
        self.location = location
        self.vertices = []
        self.triangles = []

    def check(self):
        """Check each shell before encoding and require a ground-level pivot."""
        from collections import Counter
        edges = Counter()
        for a, b, c, paint in self.triangles:
            if paint not in PALETTE or len({a, b, c}) != 3:
                raise ValueError(f"Invalid face in {self.name}")
            edges.update([(a, b), (b, c), (c, a)])
        if any(count != 1 or edges[v, u] != 1 for (u, v), count in edges.items()):
            raise ValueError(f"Open or misoriented edge in {self.name}")
        if self.location[2] or not any(z == 0 for _, _, z in self.vertices):
            raise ValueError(f"Missing ground contact on {self.name}")

    def face(self, indices, paint):
        # Fan only convex faces. Store triangles once, including the cap winding.
        for i in range(1, len(indices) - 1):
            self.triangles.append((indices[0], indices[i], indices[i + 1], paint))

    def loft(self, rings, paint):
        """Join CCW sections perpendicular to the direction of travel."""
        count = len(rings[0])
        start = len(self.vertices)
        for row in rings:
            assert len(row) == count
            self.vertices.extend(row)
        self.face(list(reversed(range(start, start + count))), paint)
        for k in range(len(rings) - 1):
            for i in range(count):
                a = start + k * count + i
                b = start + k * count + (i + 1) % count
                self.face([a, b, b + count, a + count], paint)
        end = len(self.vertices)
        self.face(list(range(end - count, end)), paint)

    def box(self, paint, x0, x1, y0, y1, z0, z1, cut=0):
        if cut:
            assert min(x1-x0, y1-y0, z1-z0) > 2 * cut
            # Truncate each of the twelve edges and close all eight corners.
            points = {}
            for i in range(8):
                for axis in range(3):
                    points[i, axis] = len(self.vertices)
                    v = []
                    for j, (a, b) in enumerate(((x0, x1), (y0, y1), (z0, z1))):
                        delta = cut if j != axis else 0
                        v.append(b - delta if i & (1 << j) else a + delta)
                    self.vertices.append(v)
            for i in range(8):
                tri = [points[i, k] for k in range(3)]
                if i.bit_count() % 2 == 0:
                    tri.reverse()
                self.face(tri, paint)
            for a in range(3):
                b, c = (a + 1) % 3, (a + 2) % 3
                for side in (0, 1):
                    u = side << a
                    v = u | (1 << b)
                    w = v | (1 << c)
                    t = u | (1 << c)
                    face = [points[i,a] for i in (u,v,w,t)]
                    self.face(face if side else face[::-1], paint)
                for i in range(8):
                    if i & (1 << a):
                        continue
                    j = i | (1 << a)
                    edge = [points[i,b], points[j,b], points[j,c], points[i,c]]
                    if bool(i & (1 << b)) == bool(i & (1 << c)):
                        edge.reverse()
                    self.face(edge, paint)
            return
        self.loft([[(x0,y0,z), (x1,y0,z), (x1,y1,z), (x0,y1,z)] for z in (z0,z1)], paint)

    def front(self, paint, profile, y0, y1):
        """Extrude a convex x,z profile with its outward face toward -Y."""
        self.loft([[(x,y,z) for x,z in profile] for y in (y1,y0)], paint)

    def turn(self, profile, sides=16, x=0, y=0):
        """Each row is (height, radius, finish coming up to this ring)."""
        start = len(self.vertices)
        for k, (z, r, material) in enumerate(profile):
            ring = len(self.vertices)
            self.vertices.extend((x + r*cos(2*pi*i/sides), y + r*sin(2*pi*i/sides), z)
                                 for i in range(sides))
            if not k:
                self.face(list(reversed(range(start, start+sides))), material)
                continue
            for i in range(sides):
                a, b = ring+i, ring+(i+1)%sides
                self.face([a-sides,b-sides,b,a], material)
        self.face(list(range(ring,ring+sides)), material)


def bench():
    m = Model("Cedar slat bench", (-1.94, -1.34, 0))
    # Section through a single casting in the Y,Z plane. The rear upright
    # leans away from the seat by 100 mm for each metre of rise.
    def rear(z):
        return -.17 - .1 * (z-.45)

    profile = [(-.206,.024),(-.137,.024),(-.097,.34),(.128,.34),
               (.171,.024),(.24,.024),(.207,.363),(.224,.384),
               (.224,.402),(rear(.402),.402),(rear(.87),.87),(rear(.89)-.02,.89),
               (rear(.89)-.05,.89),(rear(.87)-.063,.87),(-.217,.38)]
    for x in (-.693,.693):
        # Concave side profile split explicitly to keep the seat opening clear.
        n = len(m.vertices)
        for side in (-.042,.042):
            m.vertices.extend((x+side,y,z) for y,z in profile)
        size = len(profile)
        for i in range(size):
            j = (i+1)%size
            m.face([n+i,n+j,n+j+size,n+i+size],"enamel")
        for section in ([0,1,2,14], [2,3,6,14], [3,4,5,6], [14,6,7,8,9],
                        [14,9,10,11,12,13]):
            m.face([n+i for i in reversed(section)],"enamel")
            m.face([n+size+i for i in section],"enamel")
        for y in (-.171,.205):
            m.box("iron",x-.064,x+.064,y-.057,y+.057,0,.024,.005)
    m.box("iron",-.651,.651,-.037,.035,.308,.388,.006)
    for index, color in enumerate(("cedar","oak","honey","oak","cedar")):
        y = -.15 + index*.087
        m.box(color,-.9,.9,y,y+.077,.402,.448,.006)
    for i,color in enumerate(("cedar","oak","honey","oak")):
        z = .495 + i*.102
        def corner(h,depth):
            return (rear(h)+depth,h)
        board = [corner(z,.004),corner(z+.004,0),corner(z+.084,0),corner(z+.088,.004),
                 corner(z+.088,.04),corner(z+.084,.044),corner(z+.004,.044),corner(z,.04)]
        # Look down +X from the left. Reverse the profile for a +X sweep.
        m.loft([[(x,y,h) for y,h in reversed(board)] for x in (-.9,.9)],color)
        for x in (-.693,.693):
            m.loft([[(x+.009*cos(a),rear(z+.044+.009*sin(a))+d,z+.044+.009*sin(a))
                     for a in (i*pi/3 for i in range(6))] for d in (.048,.044)],"brass")
    return m


def bollard():
    m = Model("Amber band bollard", (-.59,-1.105,0))
    m.turn([(0,.106,"iron"),(.009,.11,"rim"),(.039,.11,"iron"),(.05,.10,"rim"),
            (.05,.089,"enamel"),(.082,.089,"enamel"),(.094,.078,"rim"),
            (.12,.072,"enamel"),(.635,.072,"enamel"),(.641,.069,"iron"),
            (.65,.069,"black"),(.656,.072,"rim"),(.687,.072,"enamel"),
            (.692,.071,"brass"),(.752,.071,"reflector"),(.764,.072,"brass"),
            (.789,.072,"enamel"),(.794,.069,"black"),(.803,.069,"black"),
            (.807,.078,"rim"),(.849,.078,"enamel"),(.862,.073,"rim"),
            (.881,.055,"enamel"),(.891,.028,"enamel")])
    return m


def light():
    m = Model("Crook arm streetlight", (-3.81,-1.43,0))
    m.turn([(0,.114,"iron"),(.008,.12,"rim"),(.05,.12,"enamel"),
            (.065,.109,"rim"),(.065,.09,"iron"),(.095,.09,"enamel"),
            (.112,.08,"rim"),(.43,.074,"enamel"),(.49,.062,"enamel"),
            (.505,.062,"brass"),(.518,.055,"iron"),(3.67,.041,"enamel"),
            (3.685,.051,"rim"),(3.755,.051,"iron"),(3.772,.045,"brass"),(3.79,.035,"enamel")],12)
    # Continuous neck from vertical to horizontal, then back down into the shade.
    path = []
    for i in range(7):
        a = i*pi/12
        path.append((-.35+.35*cos(a),3.79+.35*sin(a),a))
    for i in range(7):
        a = pi/2+i*pi/12
        path.append((-.88+.13*cos(a),4.01+.13*sin(a),a))
    rings = []
    for y,z,a in path:
        rings.append([(.035*cos(t),y+.035*sin(t)*cos(a),z+.035*sin(t)*sin(a))
                      for t in (i*pi/6 for i in range(12))])
    m.loft(rings,"enamel")
    m.turn([(3.653,.084,"opal"),(3.669,.145,"opal"),(3.707,.19,"opal"),
            (3.748,.196,"opal"),(3.748,.262,"iron"),(3.765,.275,"brass"),
            (3.797,.275,"enamel"),(3.818,.255,"rim"),(3.83,.213,"enamel"),
            (3.941,.09,"enamel"),(3.953,.074,"rim"),(3.968,.074,"iron"),
            (3.979,.055,"brass"),(4.01,.055,"enamel")],12,y=-1.01)
    return m


def tree():
    m = Model("Wayside ornamental tree", (2.42,-1.32,0))
    rng = Random(17)
    n = 18
    # The trunk and crown join in a single shell.
    tiers = [
        (0,0,0,.22), (.18,.01,0,.147), (.70,-.018,.016,.118),
        (1.28,.041,.018,.102), (1.58,.049,.01,.089), (1.974,-.04,0,.126),
        (2.20,-.04,0,.455), (2.36,.06,-.04,1.18), (2.79,.085,-.082,1.55),
        (3.40,-.02,.01,1.44), (3.96,-.14,.04,1.21), (4.37,-.22,.04,.77),
        (4.60,-.28,0,.35),
    ]
    bark = ["bark","ridge","bark","furrow","bark","bark"]
    leaves = ["pine","jade","leaf","sage","lime","tips"]
    for k,(z,x,y,r) in enumerate(tiers):
        for i in range(n):
            a = (i + .41 * (k % 2) + rng.uniform(-.10,.10))*2*pi/n
            if k < 6:
                radius = r * (1 + (.18 if not k and i%3 == 0 else 0))
                h = z
            else:
                lobe = cos(3*a-.65) + .4*cos(5*a+1)
                radius = r * (rng.uniform(.92,1.05) + (.12 if k<11 else .07)*lobe)
                h = z + rng.uniform(-.13,.13) * (.38 if k==12 else 1) + .105*lobe*(k-8)/4
            m.vertices.append((x+radius*cos(a),y+radius*.92*sin(a),h))
    # Fit an ornamental crown to a measured 3.20 x 2.944 m bounding box.
    crown = m.vertices[6*n:]
    for axis,span in enumerate((3.20,2.944)):
        low, high = min(p[axis] for p in crown), max(p[axis] for p in crown)
        for i,p in enumerate(crown):
            q = list(p)
            q[axis] = span*((q[axis]-low)/(high-low)-.5)
            crown[i] = tuple(q)
    # Keep the three branch collars level and radial at the attachment.
    for k, (r, z) in enumerate(((.45,2.20),(1.11,2.355))):
        for i in range(n):
            a = 2*pi*(i+.24)/n
            crown[k*n+i] = (r*cos(a),r*sin(a),z+.028*cos(3*a))
    m.vertices[6*n:] = crown
    m.face(list(range(n))[::-1],"bark")
    # Bridge pairs of openings instead of poking separate tubes into the crown.
    forks = (0,6,12)
    for k in range(len(tiers)-1):
        for i in range(n):
            if k in (3,6) and i%6 < 2:
                continue
            a = k*n + i
            b = k*n + (i+1)%n
            c, d = b+n, a+n
            for tri in ([(a,b,c),(a,c,d)] if k%2 else [(a,b,d),(b,c,d)]):
                if k < 5:
                    paint = bark[i%len(bark)]
                else:
                    shade = k-6 + rng.choice([-1,0,0,0,1])
                    paint = leaves[max(0,min(shade,5))]
                m.face(tri,paint)
    for i in forks:
        root = [3*n+i+j for j in (0,1,2,n+2,n+1,n)]
        top = [6*n+i+j for j in (n,n+1,n+2,2,1,0)]
        last = root
        for fraction, radius in ((.19,.059),(.76,.049),(1,0)):
            if fraction == 1:
                ring = top
            else:
                ring = []
                direction = 2*pi*(i+1.24)/n
                length = .10+.80*fraction
                height = 1.43 + .78*fraction**1.5
                for j in range(6):
                    a = pi*j/3 - 5*pi/6
                    x = length - radius*sin(a)*.74
                    y = radius*cos(a)
                    ring.append(len(m.vertices))
                    m.vertices.append((x*cos(direction)-y*sin(direction),
                                       x*sin(direction)+y*cos(direction),height+radius*sin(a)*.68))
            for j in range(6):
                k = (j+1)%6
                m.face([last[j],last[k],ring[k],ring[j]],"pine" if fraction==1 else bark[j])
            last = ring
    tip = len(m.vertices)
    cap = (len(tiers)-1)*n
    m.vertices.append((-.23,.08,4.73))
    for i in range(n):
        m.face([cap+i,cap+(i+1)%n,tip],"lime" if i%3 else "tips")
    return m


def entrance():
    m = Model("Number 17 arched entrance", (.32,1.22,0))
    # The threshold line is the asset origin. Model the through-opening
    # around the door, including the underside of the arch and jamb returns.
    spring = 2.16
    def arc(r,i):
        a = pi*i/16
        return (r*cos(a),spring+r*sin(a))

    for sign in (-1,1):
        def pillar(color, left, right, front, back, lo, hi, bevel=0):
            x = sorted((sign*left,sign*right))
            m.box(color,*x,front,back,lo,hi,bevel)

        pillar("sill",.745,1.67,-.075,.346,0,.285)
        pillar("sand",.745,1.67,-.052,.346,.285,spring)
        pillar("ashlar",.615,.745,-.113,.346,0,2.08)
        pillar("sill",.615,.745,-.128,.346,2.08,spring)
        pillar("rim",.55,.615,-.086,.346,0,spring)
        pillar("iron",.535,.55,-.045,.346,.014,2.11)
        pillar("sand",.745,1.67,-.052,.346,spring,3.09)
    for i in range(16):
        def band(inner,outer):
            return [arc(inner,i),arc(outer,i),arc(outer,i+1),arc(inner,i+1)]
        m.front("rim",band(.55,.615),-.086,.346)
        m.front("ashlar" if i%2 else "sand",band(.615,.745),-.113,.346)
        a,b = arc(.745,i),arc(.745,i+1)
        m.front("sand",[a,(a[0],3.09),(b[0],3.09),b],-.052,.346)
    m.box("sill",-1.67,1.67,-.068,.346,3.09,3.145)
    m.box("clay",-1.67,1.67,-.09,.346,3.145,3.305)
    m.box("ashlar",-1.72,1.72,-.135,.38,3.305,3.41,.019)

    # Fanlight, transom, stepped sill and a closed panel with a brass pull.
    m.front("sea",[arc(.55,i) for i in range(17)],.055,.115)
    for i in (3,5,8,11,13):
        angle = pi*i/16
        def ray(r,w):
            return (r*cos(angle)-w*sin(angle),spring+r*sin(angle)+w*cos(angle))
        m.front("brass",[ray(.055,-.008),ray(.539,-.008),ray(.539,.008),ray(.055,.008)],.038,.055)
    m.front("brass",[arc(.073,i) for i in range(17)],.022,.038)
    m.box("iron",-.55,.55,-.083,.346,2.11,spring)
    m.box("brass",-.535,.535,-.075,-.045,2.091,2.11)
    m.box("sill",-.55,.55,-.157,.346,0,.014,.004)
    m.box("teal",-.535,.535,.044,.116,.014,2.11)
    for left,right in ((-.535,-.445),(.445,.535)):
        m.box("trim",left,right,.018,.044,.014,2.11,.004)
    for low,high in ((.014,.164),(.708,.818),(2.018,2.11)):
        m.box("trim",-.445,.445,.018,.044,low,high,.003)
    m.box("sea",-.445,.445,.031,.044,.818,2.018)
    m.box("enamel",-.445,.445,.021,.031,1.686,1.714)
    m.box("enamel",-.014,.014,.021,.031,.818,1.686)
    m.box("brass",-.157,.157,.004,.018,.726,.80,.004)
    m.box("iron",-.128,.128,-.001,.004,.751,.779,.001)
    m.box("recess",-.415,.415,.028,.044,.196,.676,.004)
    for i in range(10):
        x = -.403 + .081*i
        m.box("teal",x,x+.077,.021,.028,.21,.662,.002)
    m.box("brass",-.514,.514,.009,.018,.031,.135,.003)
    for z in (.881,1.259):
        m.box("brass",.466,.511,-.048,.018,z-.018,z+.018,.006)
    m.box("brass",.47,.507,-.082,-.048,.842,1.298,.008)

    # A projecting enamel address tile with solid, raised numerals.
    m.box("enamel",.91,1.31,-.083,-.052,1.407,1.688,.009)
    m.box("reflector",.997,1.026,-.09,-.083,1.465,1.629)
    m.box("reflector",1.087,1.223,-.09,-.083,1.602,1.629)
    m.front("reflector",[(1.102,1.465),(1.134,1.465),(1.213,1.602),(1.18,1.602)],-.09,-.083)
    # The inside receives its own reveals, glazing stops and push rail.
    for left,right in ((-.535,-.445),(.445,.535)):
        m.box("trim",left,right,.116,.139,.014,2.11,.004)
    for low,high in ((.014,.164),(.708,.818),(2.018,2.11)):
        m.box("trim",-.445,.445,.116,.139,low,high,.003)
    m.box("sea",-.445,.445,.116,.128,.818,2.018)
    m.box("enamel",-.445,.445,.128,.138,1.686,1.714)
    m.box("enamel",-.014,.014,.128,.138,.818,1.686)
    m.box("brass",-.414,.414,.138,.162,.91,.976,.005)
    for a,b in ((-.408,-.38),(.38,.408)):
        m.box("brass",a,b,.128,.138,.92,.96)
    return m


def paving():
    m = Model("Setting - sidewalk and curb", (0,0,0))
    # Planting soil and the access strip are flush with the walking surface.
    for i in range(-7,6):
        for j in range(3):
            x = i*1.21
            y = -1.925 + j*1.21
            color = "walk" if (i-2*j)%5 else "slab"
            if i in (1,2) and j == 0:
                if i == 1:
                    m.box(color,x,1.92,y,y+1.21,-.135,0,.007)
                else:
                    m.box(color,2.92,x+1.21,y,y+1.21,-.135,0,.007)
            else:
                m.box(color,x,x+1.21,y,y+1.21,-.135,0,.007)
    for y0,y1 in ((-1.925,-1.82),(-.82,-.715)):
        m.box("walk",1.92,2.92,y0,y1,-.135,0,.007)
    for x0,x1 in ((1.92,1.96),(2.88,2.92)):
        m.box("edge",x0,x1,-1.82,-.82,-.135,0,.003)
    for y0,y1 in ((-1.82,-1.78),(-.86,-.82)):
        m.box("edge",1.96,2.88,y0,y1,-.135,0,.003)
    m.box("soil",1.96,2.88,-1.78,-.86,-.135,0)
    for i in range(-7,6):
        m.box("curb",i*1.21,(i+1)*1.21,-2.125,-1.925,-.165,0,.009)
    m.box("asphalt",-8.47,7.26,-4.0,-2.125,-.18,-.121)
    return m


# All views use the same assembly. Each camera records eye, aim and horizontal FOV.
VIEWS = {
    "Overview": ((-5.57,-14.88,7.40),(-.12,-.49,1.70),38),
    "Robot": ((-8.29,.68,.64),(-.34,-1.38,2.32),82),
    "Landing": ((-1.23,-.309,.64),(.32,1.18,1.08),67),
    "Across": ((-.185,-10.45,.64),(-.21,-.62,2.18),60),
    "Back quarter": ((6.92,4.38,3.25),(-.23,-.49,1.89),70),
    "Bench": ((-2.99,.94,1.15),(-1.94,-1.34,.445),47),
    "Feet": ((-1.53,-.41,.219),(-1.24,-1.27,.221),56),
    "Bench rear": ((-.55,-3.0,.56),(-1.94,-1.34,.45),55),
    "Bollard": ((.48,-2.73,.92),(-.59,-1.105,.44),49),
    "Lamp": ((-8.69,-7.25,2.39),(-3.81,-1.96,2.10),55),
    "Cap": ((-.14,-1.535,1.16),(-.59,-1.105,.775),42),
    "Light head": ((-4.95,-3.65,3.03),(-3.81,-1.99,3.88),46),
    "Arm": ((-5.26,-1.78,4.84),(-3.81,-1.98,3.89),60),
    "Light base": ((-4.66,-.32,.62),(-3.81,-1.43,.325),49),
    "Tree": ((3.61,-8.94,2.76),(2.42,-1.32,2.34),60),
    "Fork": ((2.94,-3.08,1.23),(2.42,-1.32,1.73),55),
    "Underside": ((3.85,.54,.50),(2.42,-1.32,1.78),66),
    "Bollard low": ((-.217,-1.66,.17),(-.59,-1.105,.13),45),
    "Root": ((3.1,-2.72,.73),(2.42,-1.32,.26),55),
    "Facade back": ((-.57,5.96,2.34),(.32,1.40,1.68),70),
    "Crown": ((3.54,2.65,7.62),(2.42,-1.32,3.52),48),
    "Entrance": ((-.21,-2.39,1.71),(.32,1.18,1.74),83),
    "Pull": ((1.21,.10,1.17),(.70,1.22,1.09),36),
    "Arch": ((.80,-.42,2.10),(.32,1.18,2.45),62),
    "Threshold": ((1.68,-.74,.69),(.55,1.22,.58),53),
    "Plaque": ((2.23,-.41,1.75),(.73,1.22,1.43),47),
    "Seat back": ((-.15,-2.41,1.53),(-1.94,-1.30,.624),61),
    "Reverse": ((-.27,13.25,4.6),(0,-.20,1.84),42),
}


def models():
    assembly = [bench(), bollard(), light(), tree(), entrance(), paving()]
    for obj in assembly:
        obj.check()
    return assembly


def write_glb(folder, objects):
    """Write flat triangular surfaces and local origins in glTF's Y-up coordinates."""
    folder.mkdir(parents=True)
    binary = bytearray()
    doc = {"asset": {"version":"2.0", "generator":"TASK-007"},
           "scene":0, "scenes":[{"nodes":list(range(len(objects)))}],
           "nodes":[], "meshes":[], "materials":[], "bufferViews":[], "accessors":[]}
    for name, rgb in PALETTE.items():
        doc["materials"].append({"name":name,"pbrMetallicRoughness":{
            "baseColorFactor":linear(rgb)+[1], "metallicFactor":.42 if name=="brass" else .04,
            "roughnessFactor":.32 if name == "sea" else .68}})

    def accessor(data, count, kind, **limits):
        index = len(doc["accessors"])
        doc["bufferViews"].append({"buffer":0,"byteOffset":len(binary),"byteLength":len(data)})
        binary.extend(data)
        doc["accessors"].append({"bufferView":index, "componentType":5126 if kind=="VEC3" else 5125,
                                 "type":kind,"count":count,**limits})
        return index

    def up(p):
        return (p[0],p[2],-p[1])

    for m in objects:
        positions = [up(p) for p in m.vertices]
        raw = b"".join(pack("<3f",*v) for v in positions)
        columns = list(zip(*positions))
        ref = accessor(raw,len(positions),"VEC3",min=list(map(min,columns)),max=list(map(max,columns)))
        primitives = []
        for i,name in enumerate(PALETTE):
            faces = [pack("<3I",a,b,c) for a,b,c,paint in m.triangles if paint==name]
            if faces:
                indices = accessor(b"".join(faces),3*len(faces),"SCALAR")
                primitives.append({"attributes":{"POSITION":ref},"indices":indices,"material":i})
        doc["nodes"].append({"mesh":len(doc["meshes"]),"name":m.name,"translation":up(m.location)})
        doc["meshes"].append({"name":m.name,"primitives":primitives})

    doc["buffers"] = [{"byteLength":len(binary)}]
    header = json.dumps(doc,separators=(",",":")).encode("utf8")
    header += b" " * (-len(header)%4)
    with (folder/"Sidewalk.glb").open("xb") as file:
        file.write(pack("<4sIII4s",b"glTF",2,28+len(header)+len(binary),len(header),b"JSON"))
        file.write(header)
        file.write(pack("<I4s",len(binary),b"BIN\0"))
        file.write(binary)
    for m in objects:
        print(m.name, len(m.triangles), "triangles")


def in_blender(bpy, objects):
    from mathutils import Vector

    scene = bpy.data.scenes.new("Sidewalk - 17")
    bpy.context.window.scene = scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1200
    scene.render.resolution_percentage = 100
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.world = bpy.data.worlds.new("Neutral sky")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (.77,.83,.89,1)
    scene.view_settings.view_transform = "Standard"
    materials = {}
    for name, rgb in PALETTE.items():
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = (*linear(rgb),1)
        mat.metallic = .42 if name == "brass" else .04
        mat.roughness = .32 if name == "sea" else .68
        materials[name] = mat
    for model in objects:
        mesh = bpy.data.meshes.new(model.name)
        mesh.from_pydata(model.vertices,[],[tri[:3] for tri in model.triangles])
        slots = {}
        for face, (_,_,_,color) in zip(mesh.polygons,model.triangles):
            if color not in slots:
                slots[color] = len(slots)
                mesh.materials.append(materials[color])
            face.material_index = slots[color]
        mesh.update()
        obj = bpy.data.objects.new(model.name,mesh)
        obj.location = model.location
        scene.collection.objects.link(obj)

    def place(data,eye,target):
        obj = bpy.data.objects.new(data.name,data)
        scene.collection.objects.link(obj)
        obj.location = eye
        obj.rotation_euler = (obj.location - Vector(target)).to_track_quat("-Z","Y").to_euler()
        return obj

    sun = bpy.data.lights.new("Daylight","SUN")
    sun.angle = .24
    sun.energy = 2.1
    place(sun,(5,-5,8),(0,0,0))
    for frame,(name,(eye,target,fov)) in enumerate(VIEWS.items(),1):
        camera = bpy.data.cameras.new(name)
        camera.angle = fov*pi/180
        camera.clip_start = .015
        camera.passepartout_alpha = 1
        obj = place(camera,eye,target)
        scene.timeline_markers.new(name,frame=frame).camera = obj
        if frame == 1:
            scene.camera = obj
    scene.frame_end = len(VIEWS)
    scene.frame_set(1)
    for screen in bpy.context.workspace.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.region_3d.view_perspective = "CAMERA"
                space.overlay.show_extras = False
                space.overlay.show_floor = False
                space.overlay.show_cursor = False
                space.shading.color_type = "MATERIAL"


if __name__ == "__main__":
    try:
        import bpy
    except ImportError:
        import sys
        if len(sys.argv) != 2:
            raise SystemExit("Usage: python build.py NEW_FOLDER")
        write_glb(Path(sys.argv[1]), models())
    else:
        in_blender(bpy, models())
