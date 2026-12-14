import sys,glob,os
from PIL import Image,ImageDraw
root='/home/user/campuscart-foundation/CampusCart-Marketing/20-Day-Campaign'
days=sys.argv[1].split(',');out=sys.argv[2]
fs=[]
for d in days: fs+=sorted(glob.glob(f'{root}/Day-{int(d):02d}/*/*.png'))
H=420;ims=[]
for f in fs:
  im=Image.open(f).convert('RGB');w=int(im.width*H/im.height);ims.append((os.path.basename(f),im.resize((w,H))))
W=2000;x=y=0;rows=[];row=[]
for n,im in ims:
  if x+im.width>W: rows.append(row);row=[];x=0
  row.append((n,im));x+=im.width+10
rows.append(row)
sheet=Image.new('RGB',(W,len(rows)*(H+30)),'#888');d=ImageDraw.Draw(sheet)
for r,row in enumerate(rows):
  x=0
  for n,im in row: sheet.paste(im,(x,r*(H+30)+24));d.text((x+2,r*(H+30)+6),n,fill='white');x+=im.width+10
sheet.save(out,quality=85);print(len(fs))
