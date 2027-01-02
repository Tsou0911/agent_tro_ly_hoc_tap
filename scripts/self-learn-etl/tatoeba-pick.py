"""S2-14 step 1: pick Tatoeba sentences written by native speakers and grade each by its hardest word (HSK 1-6 / CEFR B2).
  python -I scripts/self-learn-etl/tatoeba-pick.py .cache/tatoeba .cache/tatoeba/candidates.json
Downloads expected in the first folder: https://downloads.tatoeba.org/exports/per_language/<l>/<l>_sentences_detailed.tsv.bz2
as {cmn,eng,vie}_s.bz2, cmn-eng_links and eng-vie_links as cmn_eng.bz2 and eng_vie.bz2, user_languages.tar.bz2 as ul.bz2,
and complete.min.json (complete-hsk-vocabulary) and cefrj-vocabulary-profile-1.5.csv as hsk.json and cefrj.csv.
"""
import bz2,json,re,sys,collections,csv,io,tarfile,hashlib
R,OUT=sys.argv[1],sys.argv[2]; sys.stdout.reconfigure(encoding='utf8')
def rows(f):
    for l in bz2.open(f'{R}/{f}','rt',encoding='utf8'): yield l.rstrip('\n').split('\t')
h=lambda s:hashlib.md5(s.encode()).hexdigest()
nat=collections.defaultdict(set)
with tarfile.open(f'{R}/ul.bz2','r:bz2') as t:
    for l in io.TextIOWrapper(t.extractfile('user_languages.csv'),encoding='utf8'):
        p=l.rstrip('\n').split('\t')
        if len(p)>2 and p[1]=='5': nat[p[0]].add(p[2])
hsk={};pin={};pos={}
for e in json.load(open(f'{R}/hsk.json',encoding='utf8')):
    lv=[int(x[1]) for x in e['l'] if x[0]=='o']
    if lv: hsk[e['s']]=min(lv);pin[e['s']]=e['f'][0]['i']['y'];pos[e['s']]=e['p']
FUNC={'u','y','e','o','nr','ns','nz','r','m','q','p','c','f'}
BAD_ZH=re.compile('杀|死|酒|烟|性|毒|鬼|上帝|自杀|战争|枪|血|妓|裸|胸|强奸|政府|台湾|西藏|共产|汤姆|玛丽|疯|笨蛋|傻|恨|监狱|犯罪|地狱|魔')
def seg(s):
    s=re.sub(r'[，。！？；：“”、,.!?\s"]','',s);out=[];i=0
    while i<len(s):
        for n in range(4,0,-1):
            if s[i:i+n] in hsk: out.append(s[i:i+n]);i+=n;break
        else: return None
    return out
eng={r[0]:r for r in rows('eng_s.bz2')}
ce=collections.defaultdict(list)
for a,b in rows('cmn_eng.bz2'):
    if b in eng: ce[a].append(eng[b][2])
by=collections.defaultdict(list)
for r in rows('cmn_s.bz2'):
    i,s,u=r[0],r[2],r[3]
    if u not in nat['cmn'] or i not in ce or BAD_ZH.search(s) or not re.search('[。！？]$',s): continue
    t=seg(s)
    if not t or not 4<=len(t)<=14: continue
    L=max(hsk[w] for w in t); hard=[w for w in t if hsk[w]==L]
    if L>=4 and sum(hsk[w]>=L-1 for w in t)>4: continue
    by[L].append(dict(id=i,user=u,s=s,en=ce[i][0],hard=hard,level=f'HSK{L}'))
zh=[]
for L in range(1,7):
    seen=collections.Counter();n=0
    # rarest-first is not wanted: hash order, at most two sentences per hardest word
    for c in sorted(by[L],key=lambda c:h(c['id'])):
        w=next((w for w in c['hard'] if len(w)>1 or L<=2),None)
        if not w or seen[w]>=(3 if L==1 else 1) or n>=130: continue
        seen[w]+=1;n+=1;c['word']=w;c['pinyin']=pin[w];zh.append(c)
    print('HSK',L,len(by[L]),n)
# More gap sentences where beginners' ones are often too short to have one answer: a noun, verb or adjective, longest first.
used={c['id'] for c in zh}
for L,want in ((1,95),(2,57),(6,38)):
    seen=collections.Counter();n=0
    for c in sorted(by[L],key=lambda c:(-len(c['s'])//4,h(c['id']))):
        w=next((w for w in c['hard'] if {'n','v','a','t'}&set(pos[w]) and w not in '是有在想要会能' and seen[w]<3),None)
        if not w or c['id'] in used or n>=want: continue
        seen[w]+=1;n+=1;zh.append({**c,'word':w,'pinyin':pin[w],'extra':True})
O=['A1','A2','B1','B2'];cefr={}
for r in csv.DictReader(open(f'{R}/cefrj.csv',encoding='utf8')):
    for w in r['headword'].lower().split('/'):
        if r['CEFR'] in O: cefr[w]=min(cefr.get(w,9),O.index(r['CEFR']))
def lem(w):
    for a,b in (('',''),('s',''),('es',''),('ed',''),('ed','e'),('d',''),('ing',''),('ing','e'),('ies','y'),('ied','y'),('ly','')):
        if w.endswith(a) and w[:len(w)-len(a)]+b in cefr: return w[:len(w)-len(a)]+b
vie={r[0]:r for r in rows('vie_s.bz2')};ev={}
for a,b in rows('eng_vie.bz2'):
    if b in vie: ev.setdefault(a,(b,vie[b][2],vie[b][3]))
BAD=re.compile(r'\b(tom|mary|kill\w*|die[ds]?|dead|god|sex\w*|drunk|beer|wine|smok\w*|gun|war|murder\w*|hell|damn|hate|suicid\w*|boston|rape\w*|drug\w*)\b',re.I)
en=[];seen=set();c0=0
for i in sorted(ev,key=h):
    r=eng.get(i)
    if not r or r[3] not in nat['eng'] or BAD.search(r[2]): continue
    w=re.findall(r"[a-z]+",r[2].lower().replace("'",''));
    if not 8<=len(w)<=22: continue
    l=[lem(x) for x in w]
    if sum(x is None for x in l)>1: continue
    hard=[(x,y) for x,y in zip(w,l) if y and cefr[y]==3]
    if not hard: continue
    c0+=1
    if hard[0][1] in seen: continue
    seen.add(hard[0][1]);en.append(dict(id=i,user=r[3],s=r[2],vi=ev[i][1],vi_id=ev[i][0],vi_user=ev[i][2],word=hard[0][0],lemma=hard[0][1],level='B2'))
print('EN B2',c0,len(en))
json.dump(dict(zh=zh,en=en[:200]),open(OUT,'w',encoding='utf8'),ensure_ascii=False,indent=0)
import random;random.seed(1)
for c in random.sample(zh,18): print(c['level'],c['word'],c['s'],'|',c['en'])
for c in en[:12]: print(c['word'],'|',c['s'],'|',c['vi'])
