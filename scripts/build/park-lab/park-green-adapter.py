# Run the published 2026 implementation, retaining the original spatial and
# population stages. Only mesh serialization is bypassed for 2D output.
import json, os, sys, tempfile, contextlib, random
from pathlib import Path
root = Path(sys.argv[1])
sys.path.insert(0, str(root / 'python'))
sys.path.insert(0, str(root / 'GreenSpaces' / 'layoutmethods' / 'greenspace'))
with contextlib.redirect_stdout(sys.stderr):
    import main as green
    from shapely.geometry import Polygon
    request = json.load(sys.stdin)
    points = request['ring']
    green.site_bound = [tuple(p) for p in points]
    green.site_poly = Polygon(green.site_bound)
    green.site_area = green.site_poly.area
    green.site_xl, green.site_yl, green.site_xh, green.site_yh = map(int, green.site_poly.bounds)
    green.site_width = green.site_xh - green.site_xl
    green.site_height = green.site_yh - green.site_yl
    green.VISUALIZE = False
    green.objectize = lambda *args, **kwargs: None
    # NumPy scalar values in the original scene serializer require an explicit
    # JSON conversion with newer Python/NumPy. This changes serialization only.
    from numpy import generic, ndarray, random as np_random
    np_random.seed(request['seed'])
    original_dump = green.json.dump
    def scalar_json(value):
        if isinstance(value, generic): return value.item()
        if isinstance(value, ndarray): return value.tolist()
        raise TypeError(type(value).__name__)
    def compatible_dump(data, file, **kwargs):
        kwargs.setdefault('default', scalar_json)
        return original_dump(data, file, **kwargs)
    green.json.dump = compatible_dump
    models = json.loads((root / 'GreenSpaces' / 'layoutmethods' / 'greenspace' / 'object' / 'data.json').read_text())
    previous = os.getcwd()
    with tempfile.TemporaryDirectory(prefix='chugga-green-') as work:
        try:
            os.chdir(work)
            os.mkdir('outputs')
            green.gen_scene((models, 0, request['seed']))
            path = next(Path('outputs').glob('*.json'))
            scene = json.loads(path.read_text())
        finally:
            os.chdir(previous)
# Metadata is enough to render the installed models as metric top-down symbols.
for room in scene['rooms']:
    for obj in room.get('objList', []):
        model = models['objs'].get(obj.get('modelId'), {})
        obj['featureType'] = model.get('type', 'object')
        size = model.get('actual_size', [1, 1])
        scale = obj.get('scale', [1, 1, 1])
        obj['width2D'] = float(size[0] * scale[0])
        obj['height2D'] = float(size[1] * scale[2])
json.dump(scene, sys.stdout)
