"""Call an existing, staged TripoSplat install. Keep all outputs in this project."""
import argparse, importlib.util, json, sys, time
from pathlib import Path

p=argparse.ArgumentParser()
p.add_argument('image',type=Path)
p.add_argument('--runtime',type=Path,default=Path(r'C:\清明上河图'))
p.add_argument('--points',type=int,choices=[32768,65536,131072,262144],default=32768)
p.add_argument('--steps',type=int,default=20)
args=p.parse_args()
if not 1<=args.steps<=60:
    p.error('steps must be between 1 and 60')
path=args.image.resolve(strict=True)
root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('garden_convert',args.runtime/'splat/convert_local.py')
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
sys.path.insert(0,str(mod.TRIPO))
import torch, triposplat
weights=mod.check_weights()
if not torch.cuda.is_available():
    raise SystemExit('CUDA is unavailable')
mod.POINTS=args.points
mod.STEPS=args.steps
torch.set_num_threads(5)
src=mod.read_image(path)
out=root/'screens'/'splat-rock'/(path.stem+'-'+str(args.points)+'-'+str(time.time_ns()))
out.mkdir(parents=True,exist_ok=False)
record=dict(points=args.points,steps=args.steps,seed=mod.SEED,stages_s={},auto_mask=False,source=path.name)
start=time.perf_counter()
with torch.no_grad():
    mod.run(triposplat,torch,src,weights,out,record)
record.update(seconds=round(time.perf_counter()-start,2),gpu_peak_mib=round(torch.cuda.max_memory_allocated()/2**20,1),device=torch.cuda.get_device_name(),bytes=(out/'model.splat').stat().st_size)
(out/'log.json').write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
print(out)
print(json.dumps(record,ensure_ascii=False))
