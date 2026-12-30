"""S2-16 step 1: pick words, sentences and grammar points for the open-source banks; code decides every level, no model does.
  node scripts/self-learn-etl/fetch-raw.mjs open
  python -I scripts/self-learn-etl/open-pick.py .cache <ja|ko|de|en>     out: .cache/open/candidates-<language>.json
  the same with <ja|ko|de|en|zh>_phrases: idioms and collocations (S2-17), which have no level
  the same with <ja|ko|de|en|zh>_related: synonyms and word families of the words in the seeds, after open-build.mjs
Run the four languages at the same time; each takes about a minute (German longer the first time: it asks Kaikki word by word).
Where a level comes from (none of the exam boards publishes a word list, so every one is an estimate):
  ja  Wiktionary Appendix:JLPT; grammar: the level file of the hanabira.org set
  ko  grade of the Basic Korean Dictionary (NIKL): beginner = TOPIK I, intermediate and advanced = TOPIK II
  de  lowest CEFR level at which enough MERLIN learner texts use the word; grammar: topics OeIF lists for A1
  en  CEFR-J 1.5 (A1-B2) and Octanove (C1-C2); a glossary definition takes the level of its hardest word
"""
import bz2,collections,csv,glob,hashlib,html,io,json,os,re,sys,tarfile,time,urllib.parse,urllib.request
C,LANG=sys.argv[1:3]; O=f'{C}/open'; T=f'{C}/tatoeba'; sys.stdout.reconfigure(encoding='utf8')
h=lambda s:hashlib.md5(s.encode()).hexdigest()
read=lambda f:open(f,encoding='utf8').read()
def page_text(f): # a few Grimm Grammar pages are in cp1252
    b=open(f,'rb').read()
    try: return b.decode('utf8')
    except UnicodeDecodeError: return b.decode('cp1252')
def rows(f):
    for l in bz2.open(f'{T}/{f}','rt',encoding='utf8'): yield l.rstrip('\n').split('\t')
nat=collections.defaultdict(set)
with tarfile.open(f'{T}/ul.bz2','r:bz2') as t:
    for l in io.TextIOWrapper(t.extractfile('user_languages.csv'),encoding='utf8'):
        p=l.rstrip('\n').split('\t')
        if len(p)>2 and p[1]=='5': nat[p[0]].add(p[2])
BAD_EN=re.compile(r'\b(tom|mary|kill\w*|die[ds]?|dying|dead|death|god|sex\w*|naked|drunk|beer|wine|smok\w*|guns?|war|murder\w*|hell|damn|hate[ds]?|suicid\w*|rape\w*|drugs?|prison|jail|blood\w*|terroris\w*|trump|bomb\w*|slaves?|fat|ugly|stupid|idiot)\b',re.I)
UNGRADED='Chưa xếp cấp' # no open source grades it, so no level is claimed (S2-17)
out=[]; CE=['A1','A2','B1','B2','C1','C2']
def add(**c): out.append(c)
eng={r[0]:r for r in rows('eng_s.bz2')} if LANG[:2]!='ko' and not LANG.endswith('_related') else {}
def linked(l):
    en={}
    for a,b in rows(f'{l}_eng.bz2'):
        if b in eng: en.setdefault(a,eng[b][2])
    for r in rows(f'{l}_s.bz2'):
        if r[3] in nat[l] and r[0] in en and not BAD_EN.search(en[r[0]]): yield r[0],r[2],r[3],en[r[0]]

def kaikki(w,language='German',folder='kaikki-de'):
    f=f'{O}/{folder}/{h(w)}.json'; os.makedirs(os.path.dirname(f),exist_ok=True)
    if not os.path.exists(f):
        q=urllib.parse.quote; url=f'https://kaikki.org/dictionary/{language}/meaning/{q(w[0])}/{q(w[:2])}/{q(w)}.jsonl'
        for wait in (5,20,None):
            try: b=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'open-content-etl/1.0'}),timeout=20).read().decode(); break
            except urllib.error.HTTPError as e:
                if e.code!=404: raise
                b=''; break
            except OSError: # a dropped connection
                if wait is None: raise
                time.sleep(wait)
        open(f,'w',encoding='utf8').write(b); time.sleep(.3)
    return [json.loads(l) for l in read(f).splitlines()]

def polite(url):
    """One request at a time, a second apart; when the server says "too many", wait as long as it asks."""
    for wait in (30,60,120,None):
        try: b=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'open-content-etl/1.0'}),timeout=60).read(); time.sleep(1); return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code!=429 or wait is None: raise
            pause=e.headers.get('Retry-After',''); time.sleep(max(wait,int(pause) if pause.isdigit() else 0))
        except OSError: # a dropped connection
            if wait is None: raise
            time.sleep(wait)

def wiktionary(name,**query):
    """One answer of the Wiktionary API, all pages of it, kept in .cache/open/wikt."""
    f=f'{O}/wikt/{name}.json'; os.makedirs(os.path.dirname(f),exist_ok=True)
    if not os.path.exists(f):
        got=[];more={}
        while True:
            url='https://en.wiktionary.org/w/api.php?'+urllib.parse.urlencode({'format':'json','action':'query',**query,**more})
            d=polite(url)
            got+=d['query'].get('categorymembers') or list(d['query'].get('pages',{}).values())
            if 'continue' not in d: break
            more=d['continue']
        json.dump(got,open(f,'w',encoding='utf8'),ensure_ascii=False)
    return json.load(open(f,encoding='utf8'))
def category(c): return [x['title'] for x in wiktionary(h(c)[:12],list='categorymembers',cmtitle='Category:'+c,cmlimit=500,cmnamespace=0)]
def wikitext(titles):
    for i in range(0,len(titles),50):
        part='|'.join(titles[i:i+50])
        for p in wiktionary('t-'+h(part)[:12],prop='revisions',rvprop='content',rvslots='main',titles=part):
            if 'revisions' in p: yield p['title'],p['revisions'][0]['slots']['main']['*']

def japanese():
    words=collections.defaultdict(list); kanji=set(); known={}
    for L in 'N5 N4 N3 N2 N1'.split():
        for a,b,m,f in re.findall(r'^\|(.*?)\|\| \{\{l\|ja\|([^}|]*)\}\} \|\| (.*?) \|\| (\S+)',read(f'{O}/jlpt-{L.lower()}.wiki'),re.M):
            k=re.search(r'\{\{l\|ja\|([^}|]*)',a); w=k.group(1) if k else b
            if w in known: continue
            known[w]=L
            if f.isdigit(): words[L].append((int(f),w,b,re.sub(r'\s+',' ',m)[:160]))
        for w in known: kanji|=set(re.findall(r'[一-龯]',w))
        words[L].append(frozenset(kanji))
    ja=[s for s in linked('jpn') if 8<=len(s[1])<=32 and re.search('[。？！]$',s[1]) and s[1].count('。')<=1 and not re.search('トム|メアリー|死|殺|酒|戦争|神|自殺|彼女は美人|[A-Za-z]',s[1])]
    at=collections.defaultdict(list)
    for i,s in enumerate(ja):
        for ch in set(s[1]): at[ch].append(i)
    edge=lambda x,y: bool(re.match('[一-龯々]{2}|[ァ-ヶー]{2}',x+y))
    def ja_sentence(w,ok):
        for i in sorted(min((at[ch] for ch in w),key=len),key=lambda i:(len(ja[i][1])<12,h(ja[i][0]))):
            s=ja[i][1]; p=s.find(w)
            if p<0 or s.count(w)!=1 or (p and edge(s[p-1],w[0])) or (p+len(w)<len(s) and edge(w[-1],s[p+len(w)])): continue
            if set(re.findall('[一-龯]',s))<=ok: return ja[i]
    used=set()
    for L,want in zip('N5 N4 N3 N2 N1'.split(),(88,88,88,88,88)):
        n=0; ok=words[L].pop()
        for f,w,r,m in sorted(words[L]):
            if n>=want: break
            if len(w)<2 or (not re.search('[一-龯]',w) and len(w)<3) or re.match('that|this|what|who|where|how',m): continue
            s=ja_sentence(w,ok)
            if not s or s[0] in used: continue
            used.add(s[0]);n+=1
            add(id=f'ja-{s[0]}',kind='gap',lang='ja-JP',level=L,group='',topic='Từ vựng',word=w,title=w,reading=r if r!=w else '',gloss=m,s=s[1],en=s[3],src=f'Tatoeba #{s[0]} ({s[2]})')
    PICK_JA={'N5':['A は B より～','Noun から Noun まで','Verb たいです','Verb て ください','Verb て います','～から、～','～とき','Verb る 前に'],
     'N4':['～かもしれない','～なければ ならない','～てもいい','Verb た ことがある','Verb ながら','～ので','～すぎる','Verb ておく'],
     'N3':['～おかげで','～せいで','～たびに','～にとって','～わけではない','～はずだ'],
     'N2':['～に対して','～からといって','～ざるを得ない','～つつある','～にもかかわらず'],
     'N1':['Verbる や否や','Noun をものともせずに','Noun + ならでは','～といえども','Verbる までもない']}
    for L,titles in PICK_JA.items():
        by={x['title'].split(' (')[0].strip():x for x in json.load(open(f'{O}/hana-{L}.json',encoding='utf8'))}
        for t in titles:
            if t not in by: print('MISSING ja',L,t); continue
            x=by[t]
            add(id=f'ja-g-{h(L+t)[:8]}',kind='lesson',lang='ja-JP',level=L,topic='Mẫu câu',pattern=t,source='\n'.join([x['short_explanation'],x['long_explanation'],x['formation']]),examples=[dict(s=e['jp'],en=e['en']) for e in x['examples']],src='hanabira.org Japanese content')

def korean():
    GRADE={'초급':0,'중급':1,'고급':2}; entries=[]; stem={}
    val=lambda e,a:[html.unescape(html.unescape(v)).strip() for v in re.findall(rf'att="{a}" val="([^"]*)"',e)]
    for f in sorted(glob.glob(f'{O}/krdict/*.xml')):
        for e in read(f).split('<LexicalEntry ')[1:]:
            if 'att="vocabularyLevel" val="없음"' in e and not re.search('val="(문법‧표현|어미|조사)"',e): continue
            g=GRADE.get((val(e,'vocabularyLevel') or [''])[0]); pos=(val(e,'partOfSpeech') or [''])[0]; unit=(val(e,'lexicalUnit') or [''])[0]
            w=re.search(r'<Lemma>\s*<feat att="writtenForm" val="([^"]*)"',e)
            if not w: continue
            w=w.group(1)
            if g is not None: stem[w[:-1] if pos in('동사','형용사') else w]=min(g,stem.get(w[:-1] if pos in('동사','형용사') else w,9))
            if g is None and not (unit=='문법‧표현' or pos in('어미','조사')): continue
            sense=e.split('<Sense ')[1] if '<Sense ' in e else ''
            v=re.search(r'val="베트남어" />\s*<feat att="lemma" val="([^"]*)" />\s*<feat att="definition" val="([^"]*)"',sense)
            ex=re.findall(r'val="문장" />\s*<feat att="example" val="([^"]*)"',sense)
            if v and ex: entries.append(dict(w=w,g=g,pos=pos,id=re.search(r'val="(\d+)"',e).group(1),vi=re.sub(r'\s+',' ',html.unescape(v.group(1))).strip(' ,;'),dfn=re.sub(r'\s+',' ',html.unescape(html.unescape(v.group(2)))).strip(),ex=[html.unescape(x) for x in ex],forms=set(val(''.join(re.findall(r'<WordForm>.*?</WordForm>',e,re.S)),'writtenForm')),kdef=val(sense,'definition')[0],pron=(val(e,'pronunciation') or [''])[0]))
    def grade(tok):
        tok=re.sub(r'[^가-힣]','',tok)
        for n in range(len(tok),0,-1):
            if tok[:n] in stem: return stem[tok[:n]]
        return 3
    BAD_KO=re.compile('죽|살인|자살|술|담배|전쟁|피를|총|성관계|범죄|감옥|마약|시체|귀신')
    POS_KO={'명사':'danh từ','동사':'động từ','형용사':'tính từ','부사':'phó từ'}
    for g,(L,topic,want) in enumerate((('TOPIK I','Từ vựng sơ cấp',90),('TOPIK II','Từ vựng trung cấp',90),('TOPIK II','Từ vựng cao cấp',95))):
        n=0;seen=set()
        for e in sorted((e for e in entries if e['g']==g and e['pos'] in POS_KO),key=lambda e:h(e['id'])):
            if n>=want: break
            if e['w'] in seen or len(e['w'])<2 or BAD_KO.search(e['w']): continue
            found=None
            for s in e['ex']:
                if not 12<=len(s)<=(32 if g==0 else 45) or BAD_KO.search(s): continue
                toks=s.split(); gs=[grade(t) for t in toks]
                if sum(x>g for x in gs)>(0 if g==0 else 1): continue
                names=[e['w']] if e['pos'] in('명사','부사') else sorted(e['forms'],key=len,reverse=True)
                hit=next((f for f in names if f and s.count(f)==1 and any(re.sub(r'[^가-힣]','',t).startswith(f) for t in toks)),None)
                if hit: found=(hit,s);break
            if not found: continue
            seen.add(e['w']);n+=1
            add(id=f"ko-{e['id']}",kind='gap',lang='ko-KR',level=L,group='',topic=topic,word=found[0],title=e['w'],reading='',pron=e['pron'],pos=POS_KO[e['pos']],meaning=e['vi'],gloss=e['dfn'],s=found[1],src=f"한국어기초사전 #{e['id']}")
    # Grades of these patterns: "등급별 검색" of the NIKL teaching centre (read once, linked, not copied).
    PICK_KO={'TOPIK I':['과','-겠-','-거나','-고','-게 되다','-고 싶다','-고 있다','-기 때문','-기 전에','-기로 하다'],'TOPIK II':['-거든','-고자','-기에','-게 하다','-고 나다','-고 말다','-고 보다','-기 위해서','-고 싶어 하다'],
     UNGRADED:['까지', '마다', '밖에', '보다', '부터', '에서', '처럼', '만', '-느라고', '-니까', '-다가', '-더니', '-도록', '-려고', '-려면', '-면서', '-면', '-아서', '-아도', '-아야', '-자마자', '-지만', '-는 것 같다', '-는 동안', '-는 바람에', '-ㄴ 적이 있다', '-는 척하다', '-나 보다', '-ㄹ 수 있다', '-ㄹ 때', '-ㄹ게', '-ㄹ수록', '-아 보다', '-아 주다', '-아야 하다', '-지 말다', '-지 못하다', '-ㄹ 뻔하다', '-아 버리다', '-ㄴ 후에', '-ㄴ 지', '-는 대신에', '-는 중이다', '-아 놓다', '-아도 되다', '-는 편이다', '-다가 보다']}
    for L,ws in PICK_KO.items():
        for w in ws:
            e=next((e for e in entries if e['w']==w and e['g'] is None),None) # words have a grade, grammar has none: 과 'and' is not 과 'department'
            if not e: print('MISSING ko',w); continue
            add(id=f"ko-g-{e['id']}",kind='lesson',lang='ko-KR',level=L,topic={'TOPIK I':'Ngữ pháp sơ cấp','TOPIK II':'Ngữ pháp trung cấp'}.get(L,'Ngữ pháp mở rộng'),pattern=w,meaning=e['vi'],source=f"{e['kdef']}\nBản tiếng Việt của từ điển: {e['vi']}. {e['dfn']}",examples=[dict(s=s) for s in e['ex'][:6]],src=f"한국어기초사전 #{e['id']}")

def german():
    texts=collections.defaultdict(list)
    for d in json.load(open(f'{O}/merlin-de.json',encoding='utf8')): texts[d['cefr_level']].append(set(re.findall(r'[A-Za-zÄÖÜäöüß]+',d['text'])))
    dl={}
    for i,L in enumerate(CE[:4]):
        c=collections.Counter(w for t in texts[L] for w in t); need=max(3,round(len(texts[L])*.02))
        for w,n in c.items():
            if n>=need: dl.setdefault(w,i)
    de=[(s,re.findall(r'[A-Za-zÄÖÜäöüß]+',s[1])) for s in linked('deu') if re.search('[.?!]$',s[1]) and not re.search('Tom|Maria|tot|Krieg|Bier|Wein|Gott',s[1])]
    de=[x for x in de if 5<=len(x[1])<=12]
    lv=lambda w:dl.get(w,dl.get(w.lower(),9))
    bw=collections.defaultdict(list)
    for x in de:
        if sum(lv(w)>3 for w in x[1])<=1:
            for w in set(x[1][1:]): bw[w].append(x)   # not the first word: its capital letter says nothing
    POS_DE={'noun','verb','adj','adv'}
    SKIP=set('Herr Frau Herren Damen Liebe Lieber Euro Uhr Stadt Name Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split())
    for i,want in enumerate((85,85,85,85)):
        n=0;c=collections.Counter(w for t in texts[CE[i]] for w in t)
        for w in sorted((w for w in dl if dl[w]==i and len(w)>3 and w in bw and w not in SKIP),key=lambda w:-c[w]):
            if n>=want: break
            good=[x for x in bw[w] if x[1].count(w)==1 and x[0][1].count(w)==1 and all(lv(y)<=max(i,1) or y==w for y in x[1])]
            if not good: continue
            e=next((e for e in kaikki(w) if e.get('pos') in POS_DE and any('form_of' not in s and 'alt_of' not in s and s.get('glosses') for s in e['senses'])),None)
            if not e or (e['pos']=='noun')!=w[0].isupper(): continue
            s,_=min(good,key=lambda x:(len(x[1])<7,h(x[0][0])))
            sense=next(x for x in e['senses'] if 'form_of' not in x and 'alt_of' not in x and x.get('glosses'))
            title=w;known={}
            if e['pos']=='noun':
                tags=set(sense.get('tags',[]))|{t for x in e['senses'] for t in x.get('tags',[])}|{t for x in e.get('head_templates',[]) for t in re.findall(r'\b(masculine|feminine|neuter)\b',x.get('expansion','').replace(' m ',' masculine ').replace(' f ',' feminine ').replace(' n ',' neuter '))}
                g=[a for t,a in (('masculine','der'),('feminine','die'),('neuter','das')) if t in tags]
                if 'plural-only' in sense.get('tags',[]): g=['die'] # Leute, Eltern
                if len(g)!=1: continue
                pl=next((f['form'] for f in e.get('forms',[]) if f.get('tags')==['plural']),'')
                title=f'{g[0]} {w}'; known={'pos':'danh từ'+(f', số nhiều: die {pl}' if pl and pl!='-' else '')} # other words: the writer reads the part of speech off the sentence
            ipa=next((x['ipa'] for x in e.get('sounds',[]) if x.get('ipa')),'')
            n+=1
            add(id=f'de-{s[0]}-{h(w)[:4]}',kind='gap',lang='de-DE',level=CE[i],group='',topic='Từ vựng',word=w,title=title,reading='',pron=ipa,gloss='; '.join(sense['glosses'])[:160],s=s[1],en=s[3],src=f'Tatoeba #{s[0]} ({s[2]})',**known)
    PICK_DE=[('no_02','Giống của danh từ: der, die, das'),('no_03','Số nhiều của danh từ'),('v_02','Chia động từ có quy tắc ở thì hiện tại'),('vi_11','Động từ sein'),('vi_05','Động từ haben'),('cas_03','Cách bốn: Akkusativ'),('con_02','Phủ định với nicht và kein'),('vm_01','Động từ khuyết thiếu'),('v_04','Động từ tách'),('vcp_01','Thì Perfekt: khái quát'),('vcp_02','Thì Perfekt của động từ có quy tắc'),('cas_07','Cách ba: Dativ'),('cas_09','Giới từ đi với hai cách'),('con_04','Câu phụ với weil')]
    MORE_DE=[('adj_02', 'Đuôi tính từ sau ein, kein, mein'), ('adj_03', 'Đuôi tính từ sau der, die, das'), ('adj_04', 'Đuôi tính từ khi không có mạo từ'), ('adj_05', 'So sánh hơn và so sánh nhất'), ('cas_08', 'Cách hai: Genitiv'), ('con_03', 'Liên từ đẳng lập'), ('con_06', 'Trật tự từ trong câu'), ('no_04', 'Danh từ giống đực yếu'), ('pro_05', 'Đại từ quan hệ'), ('v_05', 'Động từ có tiền tố không tách'), ('vcp_03', 'Thì Perfekt: động từ bất quy tắc với haben'), ('vcp_04', 'Thì Perfekt: động từ bất quy tắc với sein'), ('vf_01', 'Thì tương lai Futur I'), ('vi_15', 'Phân biệt wissen và kennen'), ('vimp_01', 'Câu mệnh lệnh'), ('vinf_01', 'Cấu trúc nguyên thể với zu'), ('vm_02', 'Động từ khuyết thiếu ở quá khứ'), ('vpass_01', 'Thể bị động ở hiện tại'), ('vpass_03', 'Thể bị động ở quá khứ'), ('vpp_01', 'Thì Plusquamperfekt'), ('vrf_01', 'Động từ phản thân'), ('vsp_01', 'Thì Präteritum: động từ có quy tắc'), ('vsp_02', 'Thì Präteritum: động từ bất quy tắc'), ('vsub_02', 'Konjunktiv II ở hiện tại'), ('vsub_03', 'Konjunktiv II ở quá khứ'), ('vsub_04', 'Câu tường thuật: Konjunktiv I')]
    for page,title in PICK_DE+MORE_DE:
        t=re.sub(r'(?s)<(script|style).*?</\1>|<!--.*?-->','',page_text(f'{O}/gg/{page}.html'));t=re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',t)))
        t=t[t.rfind('spelling reform')+15:].strip()
        add(id=f'de-g-{page}',kind='lesson',lang='de-DE',**(dict(level='A1',topic='Ngữ pháp cơ bản') if (page,title) in PICK_DE else dict(level=UNGRADED,topic='Ngữ pháp mở rộng')),pattern=title,source=t[:4500],examples=[],src=f'Grimm Grammar, https://coerll.utexas.edu/gg/gr/{page}.html')

def english():
    cefr={}
    for f in (f'{T}/cefrj.csv',f'{O}/c1c2.csv'):
        for r in csv.DictReader(open(f,encoding='utf-8-sig')):
            for w in r['headword'].lower().split('/'):
                if r['CEFR'] in CE: cefr[w.strip()]=min(cefr.get(w.strip(),9),CE.index(r['CEFR']))
    def lem(w):
        for a,b in (('',''),('s',''),('es',''),('ed',''),('ed','e'),('d',''),('ing',''),('ing','e'),('ies','y'),('ied','y'),('ly','')):
            if w.endswith(a) and w[:len(w)-len(a)]+b in cefr: return w[:len(w)-len(a)]+b
    have={k['title_target'].lower() for f in glob.glob('supabase/seeds/self-learn-en*.json') if 'open' not in f for k in json.load(open(f,encoding='utf8'))['knowledge_items'] if k['kind']=='vocab'}
    bw=collections.defaultdict(list)
    for r in eng.values():
        if r[3] not in nat['eng'] or BAD_EN.search(r[2]) or not re.search('[.?!]$',r[2]): continue
        ws=re.findall(r"[a-z]+",r[2].lower().replace("'",''))
        if 8<=len(ws)<=18:
            for w in set(ws): bw[w].append((r,ws))
    LISTS=[('nawl','Học thuật','New Academic Word List',(2,3,4),12,'NAWL 1.2'),('bsl','Kinh doanh và tài chính','Business Service List',(1,2,3),12,'BSL 1.2'),('tsl','TOEIC','TOEIC Service List',(1,2,3),11,'TSL 1.2'),('ngsls','Giao tiếp hằng ngày','Từ thường gặp khi nói',(0,1,2),13,'NGSL-Spoken 1.2')]
    for f,group,topic,levels,want,name in LISTS:
        n=collections.Counter(); src=open(f'{O}/{f}.csv',encoding='utf-8-sig',errors='replace').read().splitlines()[1:]
        for k,row in enumerate(sorted((r.split(',') for r in src),key=lambda r:int(r[1]) if r[1].isdigit() else 9999)):
            w=row[0].strip().lower()
            if f=='ngsls' and k<120 or len(w)<4 or w in have or cefr.get(w) not in levels or n[cefr[w]]>=want: continue
            good=[x for x in bw.get(w,[]) if x[1].count(w)==1 and x[0][2].count(w)==1 and sum((cefr.get(lem(y) or '',9))>max(cefr[w],1) for y in x[1])==0]
            if not good: continue
            r,_=min(good,key=lambda x:(-min(len(x[1]),12),h(x[0][0])))
            have.add(w);n[cefr[w]]+=1
            add(id=f'en-{r[0]}-{h(w)[:4]}',kind='gap',lang='en-US',level=CE[cefr[w]],group=group,topic=topic,word=w,title=w,reading='',gloss='',s=r[2],src=f'Tatoeba #{r[0]} ({r[3]})',list=name)
    AI='accuracy agent batch class distribution evaluation feature generalization inference label layer loss model objective parameter policy prompt training weight noise metric temperature reward environment'.split()
    t=read(f'{O}/ml-glossary.html')
    for w,b in re.findall(r'<h2 class="hide-from-toc"[^>]*data-text="\s*([^"]*)"[^>]*>.*?</h2>(.*?)(?=<h2|$)',t,re.S):
        if w not in AI: continue
        ps=[re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>','',p))).strip() for p in re.findall(r'<p>(.*?)</p>',b,re.S)]
        d=next((p for p in ps if len(p)>30 and not p.startswith('See ')),'')
        d=re.split(r'(?<=[a-z)"])\. ',d)[0].rstrip('.')+'.'
        if re.search(rf'\b{w}',d,re.I) or len(d)>220 or w in have: continue
        L=max([cefr.get(w,2)]+[cefr[l] for y in re.findall('[a-z]+',d.lower()) if (l:=lem(y))])
        add(id=f'en-ml-{w}',kind='gap',lang='en-US',level=CE[L],group='AI và học máy',topic='Thuật ngữ học máy',word=w,title=w,reading='',gloss=d,s=f'{w}: {d}',src='Google Machine Learning Glossary',define=True)

FUNCTION=set('a an the of to in on at for with and or my your his her its our their one some any no not be is are was were do does did have has had this that it he she they we you i as by from up out off so all very more der die das den dem des ein eine einen einem einer eines und oder nicht kein keine zu von mit auf an im am in ist sind sich'.split())
def phrases(lang):
    """S2-17: idioms and collocations. The phrase comes from Wiktionary, the sentence is a native speaker's (Tatoeba)."""
    tat,name,code={'en':('eng','English','en-US'),'de':('deu','German','de-DE'),'ja':('jpn','Japanese','ja-JP'),'zh':('cmn','Chinese','zh-CN')}[lang]
    cjk=lang in('ja','zh'); t2s={}; simple=set()
    if lang=='zh':
        for x in json.load(open(f'{T}/hsk.json',encoding='utf8')):
            simple|=set(x['s'])
            for f in x['f']:
                if len(f['t'])==len(x['s']): t2s.update(zip(f['t'],x['s']))
    plain=lambda w:''.join(t2s.get(c,c) for c in w)
    BAD=re.compile('Tom|Maria|Mary|トム|メアリー|汤姆|玛丽|死|殺|杀|酒|戦争|战争|自殺|自杀|tot|Tod|Krieg|Bier|Wein|Gott|Teufel|Arsch|Scheiß')
    ok=[]
    for r in ([x for x in eng.values() if x[3] in nat['eng']] if lang=='en' else [(a,None,b,c) for a,b,c,e in linked(tat)]):
        s=r[2]
        if BAD_EN.search(s) or BAD.search(s) or not re.search('[.?!。？！]$',s): continue
        if cjk and not 8<=len(s)<=32 or not cjk and not 6<=len(s.split())<=16: continue
        if lang=='zh' and not set(re.findall('[一-龯]',s))<=simple: continue
        ok.append((r[0],s,r[3]))
    # where a phrase may start: by character (cjk) or by word
    at=collections.defaultdict(list)
    for x in ok:
        for k in (set(x[1]) if cjk else set(re.findall(r"[\w']+",x[1].lower()))): at[k].append(x)
    def having(p):
        keys=list(p) if cjk else re.findall(r"[\w']+",p.lower())
        if not keys: return []
        low=min((at.get(k,[]) for k in keys),key=len)
        hit=(lambda s:s.count(p)==1) if cjk else (lambda s:len(re.findall(rf'(?<!\w){re.escape(p)}(?!\w)',s,re.I))==1)
        return [x for x in low if hit(x[1])]
    used=set()
    def take(p,word,kind,gloss):
        best=[x for x in having(p) if x[0] not in used and x[1].count(word)==1]
        if not best: return False
        n,s,user=min(best,key=lambda x:(abs(len(x[1])-(18 if cjk else 55))//(4 if cjk else 12),h(x[0]))); used.add(n)
        at_=s if cjk else re.search(rf'(?<!\w){re.escape(p)}(?!\w)',s,re.I).group(0)
        if not cjk and word==p: word=at_
        idiom=kind=='idiom'
        add(id=f'{lang}-{kind[0]}-{n}',kind='gap',lang=code,level=UNGRADED,group='Thành ngữ' if idiom else 'Kết hợp từ',topic='Thành ngữ thường gặp' if idiom else 'Cụm từ hay đi cùng nhau',phrase=kind,word=word,title=p,reading='',pos='thành ngữ' if idiom else 'cụm từ',gloss=gloss[:200],s=s,src=f'Tatoeba #{n} ({user})')
        return True
    # idioms, the most used first
    cat={'zh':'Mandarin chengyu'}.get(lang,f'{name} idioms')
    ids=[w for w in category(cat) if (4<=len(w)<=8 if cjk else len(w.split())>=(3 if lang=='en' else 2) and w[0].islower()) and not BAD.search(w) and not BAD_EN.search(w)]
    if lang=='zh': ids=[w for w in dict.fromkeys(map(plain,ids)) if set(w)<=simple]
    ranked=sorted(((len(x),w) for w in ids if (x:=having(w))),key=lambda t:(-t[0],h(t[1])))
    n=0
    for c,w in ranked:
        if n>=30: break
        if lang=='en' and c>60: continue # so common that it is hardly an idiom: a long time
        g=[s2['glosses'][-1] for e in kaikki(w,name,f'kaikki-{lang}') for s2 in e['senses'] if s2.get('glosses') and not {'vulgar','offensive','derogatory','sexual'}&set(s2.get('tags',[]))]
        if lang=='en' and any(re.search('other than figuratively|[Ll]iterally',x) for x in g): continue # its sentence would mostly mean the words themselves
        if g and take(w,w,'idiom','; '.join(g[:2])): n+=1
    print(lang,'idioms found',len(ranked))
    if lang=='ja': return # shortcut: no open source lists Japanese collocations; add one here when it exists
    pat=re.compile(r'\{\{zh-co\|([^|}]*)\|?([^|}]*)' if lang=='zh' else r'\{\{(?:co|coi|collocation)\|'+lang+r'\|([^|}]*)()')
    pages=category(f"{'Mandarin' if lang=='zh' else name} terms with collocations")
    if lang=='en':
        cefr={w:r['CEFR'] for r in csv.DictReader(open(f'{T}/cefrj.csv',encoding='utf-8-sig')) for w in r['headword'].lower().split('/')}
        pages=[w for w in pages if cefr.get(w) in('A2','B1','B2')]
    found=[]
    for title,text in wikitext(pages):
        for p,g in pat.findall(text):
            p=re.sub(r"'{3}|\[\[(?:[^|\]]*\|)?|\]\]|\{[^}]*\}",'',p).strip(' .,;:')
            t=plain(title); toks=plain(p).split()
            if BAD.search(p) or BAD_EN.search(p) or not 2<=len(toks)<=4 or re.search(r'[^\w \'äöüßÄÖÜ-]',p): continue
            rest=[x for x in toks if t.lower() not in x.lower() and x.lower() not in FUNCTION]
            p2=''.join(toks) if cjk else ' '.join(toks)
            if len(rest)!=1 or (not cjk and len(rest[0])<3): continue
            if (k:=len(having(p2))): found.append((k,p2,rest[0],t,g))
    n=0;heads=set()
    for k,p,w,t,g in sorted(found,key=lambda f:(-f[0],h(f[1]))):
        if n>=34: break
        if t in heads or w in heads: continue
        if take(p,w,'collocation',re.sub("'{3}|\\[|\\]",'',g)): heads|={t,w};n+=1
    print(lang,'collocations found',len(found))

def korean_phrases():
    n=collections.Counter(); used=set(); val=lambda e,a:[html.unescape(html.unescape(v)).strip() for v in re.findall(rf'att="{a}" val="([^"]*)"',e)]
    BAD=re.compile('죽|살인|자살|술|담배|전쟁|피를|총|범죄|감옥|시체|귀신|욕|똥|거지|미친|저승|강간|바람을 피|몸을 섞|살을 섞|숨을|도박|이혼|폭행|칼')
    es=[e for f in glob.glob(f'{O}/krdict/*.xml') for e in read(f).split('<LexicalEntry ')[1:]]
    corpus='\n'.join(html.unescape(x) for e in es for x in re.findall(r'val="문장" />\s*<feat att="example" val="([^"]*)"',e))
    def often(e): # idioms the dictionary itself uses in many sentences come first
        w=re.search(r'<Lemma>\s*<feat att="writtenForm" val="([^"]*)"',e)
        return -corpus.count(w.group(1)[:-1]) if w and 'val="관용구"' in e else 0
    for e in sorted(es,key=lambda e:(often(e),h(e))):
        unit=(val(e,'lexicalUnit') or [''])[0]; w=re.search(r'<Lemma>\s*<feat att="writtenForm" val="([^"]*)"',e); wid=re.search(r'val="(\d+)"',e).group(1)
        if not w or '<Sense ' not in e: continue
        w=w.group(1); sense=e.split('<Sense ')[1]
        ex=lambda kind:[html.unescape(x) for x in re.findall(rf'val="{kind}" />\s*<feat att="example" val="([^"]*)"',sense)]
        good=[s.strip() for s in ex('문장') if 12<=len(s)<=45 and not BAD.search(s)]
        if unit=='관용구' and n['i']<36 and not re.search(r'[()]',w) and not BAD.search(w):
            v=re.search(r'val="베트남어" />\s*<feat att="lemma" val="([^"]*)" />\s*<feat att="definition" val="([^"]*)"',sense); stem=w[:-1]
            s=next((s for s in good if s.count(stem)==1),None)
            if not v or not s or not v.group(1): continue
            word=re.search(re.escape(stem)+r'[가-힣]*',s).group(0); n['i']+=1
            add(id=f'ko-i-{wid}-{h(w)[:4]}',kind='gap',lang='ko-KR',level=UNGRADED,group='Thành ngữ',topic='Thành ngữ thường gặp',phrase='idiom',word=word,title=w,reading='',pos='thành ngữ',meaning=html.unescape(v.group(1)).strip(' ,;'),gloss=html.unescape(v.group(2)),s=s,src=f'한국어기초사전 #{wid}')
        elif n['c']<34 and re.search('vocabularyLevel" val="(초급|중급)"',e) and 'val="명사"' in e:
            for p in ex('구'):
                t=p.strip(' .').split(); p=' '.join(t)
                if len(t)!=2 or not t[0].startswith(w) or not re.search('[을를이가]$',t[0]) or not t[1].endswith('다') or len(t[1])<3: continue
                m=next((m for s in good if (m:=re.search(rf'(?<!\S){re.escape(t[0])} ({re.escape(t[1][:-1])}[가-힣]*)',s)) and s.count(m.group(1))==1),None)
                if not m or t[1] in used: continue
                used.add(t[1]);n['c']+=1
                add(id=f'ko-c-{wid}',kind='gap',lang='ko-KR',level=UNGRADED,group='Kết hợp từ',topic='Cụm từ hay đi cùng nhau',phrase='collocation',word=m.group(1),title=p,reading='',pos='cụm từ',gloss='',s=m.string,src=f'한국어기초사전 #{wid}'); break

def related():
    """S2-17: synonyms and word family of the words already in the seeds, from a dictionary; only words a learner of the bank may know."""
    import zipfile
    lang=LANG[:2]; known=set(); syn=collections.defaultdict(list); fam=collections.defaultdict(list)
    files=[f'supabase/seeds/self-learn-{lang}-open.json']+{'en':['supabase/seeds/self-learn-en-b2.json'],'zh':['supabase/seeds/self-learn-zh-tatoeba.json']}.get(lang,[])
    words=[k for f in files if os.path.exists(f) for k in json.load(open(f,encoding='utf8'))['knowledge_items'] if k['kind']=='vocab' and k.get('collection','') not in('Thành ngữ','Kết hợp từ')]
    if lang=='en':
        for f in (f'{T}/cefrj.csv',f'{O}/c1c2.csv'): known|={w.strip() for r in csv.DictReader(open(f,encoding='utf-8-sig')) for w in r['headword'].lower().split('/')}
        z=zipfile.ZipFile(f'{O}/oewn-2026.zip'); load=lambda part:{k:v for n in z.namelist() if part(n.split('/')[-1]) for k,v in json.loads(z.read(n)).items()}
        entries=load(lambda n:n.startswith('entries-')); sets=load(lambda n:re.match(r'(noun|verb|adj|adv)\.',n))
        for k in words:
            w=k['title_target'].lower()
            for p in entries.get(w,{}).values():
                for s in p['sense'][:4]:
                    syn[k['slug']]+=[m for m in sets[s['synset']]['members']]; fam[k['slug']]+=[d.split('%')[0].replace('_',' ') for d in s.get('derivation',[])]
    elif lang=='ko':
        want={k['source_attribution'].split('#')[1].split(',')[0]:k['slug'] for k in words}; grade=set(); hold=[]
        for f in glob.glob(f'{O}/krdict/*.xml'):
            for e in read(f).split('<LexicalEntry ')[1:]:
                w=re.search(r'<Lemma>\s*<feat att="writtenForm" val="([^"]*)"',e); i=re.search(r'val="(\d+)"',e).group(1)
                if w and re.search('vocabularyLevel" val="(초급|중급|고급)"',e): grade.add(w.group(1))
                if i in want and 'val="단어"' in e:
                    sense=e.split('<Sense ')[1] if '<Sense ' in e else ''
                    syn[want[i]]+=re.findall(r'val="유의어" />\s*<feat att="id" val="\d+" />\s*<feat att="lemma" val="([^"]*)"',sense)
                    fam[want[i]]+=re.findall(r'val="파생어" />\s*<feat att="id" val="\d+" />\s*<feat att="writtenForm" val="([^"]*)"',e)
        fam={k:[re.sub(r'\d+$','',w) for w in v] for k,v in fam.items()}; fam=collections.defaultdict(list,fam) # 표면적02: the number tells homonyms apart
        known=grade|{w for v in fam.values() for w in v}
    else:
        name={'de':'German','ja':'Japanese','zh':'Chinese'}[lang]
        if lang=='ja': known={w for L in '54321' for a,b,m,f in re.findall(r'^\|(.*?)\|\| \{\{l\|ja\|([^}|]*)\}\} \|\| (.*?) \|\| (\S+)',read(f'{O}/jlpt-n{L}.wiki'),re.M) for w in (re.findall(r'\{\{l\|ja\|([^}|]*)',a)[:1] or [b])}
        elif lang=='zh': known={x['s'] for x in json.load(open(f'{T}/hsk.json',encoding='utf8'))}
        else:
            c=collections.Counter(w for r in rows('deu_s.bz2') for w in set(re.findall(r'[A-Za-zÄÖÜäöüß]+',r[2]))); known={w for w,n in c.items() if n>=40}
        for k in words:
            w=k['title_target'].split(' ')[-1] if lang=='de' else k['title_target']
            for e in kaikki(w,name,'kaikki-'+lang):
                pick=lambda key,o:[x['word'] for x in o.get(key,[]) if x.get('word')]
                syn[k['slug']]+=pick('synonyms',e)+[x for s in e['senses'] for x in pick('synonyms',s)]
                fam[k['slug']]+=pick('derived',e)+pick('related',e)
    for k in words:
        own={k['title_target'],k['title_target'].split(' ')[-1]}
        tidy=lambda l:[w for w in dict.fromkeys(l) if w in known and w not in own and not BAD_EN.search(w)][:12]
        a=tidy(syn[k['slug']]); b=[w for w in tidy(fam[k['slug']]) if w not in a]
        if a or b: add(id='rel-'+k['slug'],kind='related',lang=k['language'],level=k['display_level'],topic='',word=k['title_target'],title=k['title_target'],meaning=k['title_vi'].split(' — ',1)[-1],s=k['examples'][0]['target'],synonyms=a,family=b,src='')
    print(lang,len(words),'words,',len(out),'with a synonym or a relative')

if LANG.endswith('_related'): related()
elif LANG.endswith('_phrases'): korean_phrases() if LANG=='ko_phrases' else phrases(LANG[:2])
else: dict(ja=japanese,ko=korean,de=german,en=english)[LANG]()
ids=[c['id'] for c in out]; assert len(ids)==len(set(ids)),[i for i,n in collections.Counter(ids).items() if n>1]
json.dump(out,open(f'{O}/candidates-{LANG}.json','w',encoding='utf8'),ensure_ascii=False,indent=0)
for k,n in sorted(collections.Counter((c['lang'],c['kind'],c['level'],c.get('group',''),c['topic']) for c in out).items()): print(n,*k)
import random;random.seed(2)
for c in random.sample(gaps:=[c for c in out if c['kind']=='gap'],min(8,len(gaps))): print(c['lang'],c['level'],c['title'],'|',c['word'],'|',c['gloss'][:50],'|',c['s'])
