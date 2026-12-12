import csv, json, sys
csv.field_size_limit(sys.maxsize)

def load(p):
    rows = list(csv.reader(open(p, encoding='utf-8')))
    return json.loads(rows[1][0])

S = load('scripts/staging_snapshot.csv')
P = load('scripts/prod_snapshot.csv')
json.dump(P, open('scripts/prod_snapshot.json', 'w'), indent=1)

def idx(d, key, fn):
    return {fn(x): x for x in d[key]}

def section(title, items):
    print(f'\n=== {title} ({len(items)}) ===')
    for i in items:
        print('  ' + i)

def diff(key, fn, fields=None, label=None):
    s, p = idx(S, key, fn), idx(P, key, fn)
    section(f'{label or key}: in STAGING, missing in PROD', [k for k in sorted(s) if k not in p])
    section(f'{label or key}: in PROD only', [k for k in sorted(p) if k not in s])
    if fields:
        out = []
        for k in sorted(s):
            if k in p:
                for f in fields:
                    if s[k].get(f) != p[k].get(f):
                        out.append(f'{k} [{f}]\n      staging: {s[k].get(f)}\n      prod:    {p[k].get(f)}')
        section(f'{label or key}: DIFFERENT definition', out)

diff('tables', lambda x: x['table'], ['rls_enabled'])
diff('columns', lambda x: f"{x['table']}.{x['column']}", ['type', 'nullable', 'default'])
diff('enums', lambda x: x['enum'], ['values'])
diff('constraints', lambda x: f"{x['table']}.{x['constraint_name']}", ['definition'])
diff('indexes', lambda x: f"{x['table']}.{x['index_name']}", ['definition'])
diff('rls_policies', lambda x: f"{x['table']}.{x['policy_name']}", ['cmd', 'qual', 'with_check', 'roles'])
diff('functions', lambda x: f"{x['function_name']}({x['arguments']})", ['return_type', 'security_definer'])
diff('triggers', lambda x: f"{x['table']}.{x['trigger_name']}.{x['event']}", ['statement', 'timing'])

