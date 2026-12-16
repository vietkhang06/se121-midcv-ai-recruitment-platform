import csv, json, pathlib, math, collections, sys
d=pathlib.Path(sys.argv[1]).resolve() if len(sys.argv)>1 else pathlib.Path(__file__).resolve().parents[1]/'docs/handoff/vk-h4-20261216/B'
rows=list(csv.DictReader((d/'per_case.csv').open(encoding='utf-8-sig')))
db={r['application_id']:r for r in json.loads((d/'raw/db_snapshots.json').read_text(encoding='utf8'))}
api={}
for line in (d/'live_trace/backend.jsonl').read_text(encoding='utf8').splitlines():
    event=json.loads(line)
    if '/rankings?page=' in event['path'] and event['http_status']==200:
        for item in event.get('response',{}).get('data',{}).get('content',[]):
            api[item['applicationId']]=item
inspections={r['application_id']:r for r in map(json.loads,(d/'raw/inspections.jsonl').read_text(encoding='utf8').splitlines())}
assert len(rows)==len(api)==len(db)==len(inspections)==120
for row in rows:
    key=row['application_id']; a=api[key]; b=db[key]; ins=inspections[key]['response']['data']
    assert row['job_id']==b['job_id']
    assert math.isclose(float(row['score']),float(a.get('overallMatchScore',a.get('overallScore'))),abs_tol=1e-10)
    assert math.isclose(float(row['score']),float(b['overall_score']),abs_tol=1e-10)
    assert math.isclose(float(row['score']),float(ins['overallScore']),abs_tol=1e-10)
    assert int(row['server_rank'])==a['rank']
    assert row['cv_version_id']==b['applied_cv_version_id']==ins['cvVersionId']
    assert row['jd_version_id']==b['applied_jd_version_id']==ins['jdVersionId']
    assert b['snapshot_count']==1 and b['status']=='PGVECTOR_READY'
print('RAW_API_DB_INSPECTION_AGREEMENT',len(rows))
def dcg(values): return sum((2**v-1)/math.log2(i+2) for i,v in enumerate(values))
for order in ('locked_rank','server_rank'):
    for scope in ('calibration','evaluation','full'):
        groups=collections.defaultdict(list)
        for row in rows:
            if scope=='full' or row['split']==scope: groups[row['jd_id']].append(row)
        for k in (3,5):
            p=n=0
            for group in groups.values():
                actual=[int(r['relevance']) for r in sorted(group,key=lambda r:int(r[order]))[:k]]
                ideal=sorted([int(r['relevance']) for r in group],reverse=True)[:k]
                p+=sum(x>=2 for x in actual)/k
                n+=dcg(actual)/dcg(ideal) if dcg(ideal) else 0
            print(order,scope,k,'P',p/len(groups),'NDCG',n/len(groups))
ties=collections.Counter((r['jd_id'],r['score']) for r in rows)
print('TIE_SCORE_GROUPS',sum(n>1 for n in ties.values()))
print('RANK_MISMATCH_COUNT',sum(r['server_rank']!=r['locked_rank'] for r in rows))
ex=list(csv.DictReader((d/'extraction_per_field.csv').open(encoding='utf-8-sig')))
tp=fp=fn=0
for r in ex:
    a,b=set(json.loads(r['expected'])),set(json.loads(r['predicted']))
    tp+=len(a&b);fp+=len(b-a);fn+=len(a-b)
print('INDEPENDENT_EXTRACTION',tp,fp,fn,'MICRO_F1',2*tp/(2*tp+fp+fn))
