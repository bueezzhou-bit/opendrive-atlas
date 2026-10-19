import json,math
rs=json.load(open('output/template-review/source-index.json',encoding='utf8')); candidates=[]
for r in rs:
 if not(8<r['length']<350 and .25<abs(r['turn'])<3.4):continue
 p=r['points'];a,b,c=p[0],p[len(p)//2],p[-1];d=2*(a[0]*(b[1]-c[1])+b[0]*(c[1]-a[1])+c[0]*(a[1]-b[1]))
 if abs(d)<.01:continue
 aa=a[0]**2+a[1]**2;bb=b[0]**2+b[1]**2;cc=c[0]**2+c[1]**2
 x=(aa*(b[1]-c[1])+bb*(c[1]-a[1])+cc*(a[1]-b[1]))/d;y=(aa*(c[0]-b[0])+bb*(a[0]-c[0])+cc*(b[0]-a[0]))/d
 radius=math.hypot(a[0]-x,a[1]-y)
 if 12<radius<100 and max(abs(math.hypot(q[0]-x,q[1]-y)-radius) for q in p)<radius*.08:candidates.append(dict(id=r['id'],x=x,y=y,r=radius,turn=r['turn']))
groups=[]
for a in candidates:
 g=next((g for g in groups if math.hypot(a['x']-g[0]['x'],a['y']-g[0]['y'])<12 and abs(a['r']-g[0]['r'])<12),None)
 if g is None:groups.append([a])
 else:g.append(a)
result=[g for g in groups if sum(abs(a['turn']) for a in g)>5.6 and len(g)>2]
json.dump(result,open('output/template-review/circle-seeds.json','w'),indent=2)
print('Circular candidates:',len(result))
