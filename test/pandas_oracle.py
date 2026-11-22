"""Independent reference: native pandas merge and native key groupby, no JS key encoder."""
import json
import sys
import platform
import pandas as pd


def clean(value):
    if isinstance(value, list):
        return [clean(v) for v in value]
    if pd.isna(value):
        return None
    return value.item() if hasattr(value, 'item') else value


def grouped(frame, keys):
    # This aggregation is independent of merge and independently obtains source rows.
    data = frame.groupby(keys, dropna=False, sort=False).agg(
        count=('_source_row', 'size'), rows=('_source_row', list)).reset_index()
    return [{'key': [clean(row[k]) for k in keys], 'count': int(row['count']),
             'rows': clean(row['rows'])} for row in data.to_dict('records')]


payload = json.load(sys.stdin)
answers = []
for case in payload['cases']:
    keys = case['keys']
    # object dtype preserves strings versus numeric keys, including all-null/empty frames.
    left = pd.DataFrame(case['left'], columns=keys, dtype=object)
    right = pd.DataFrame(case['right'], columns=keys, dtype=object)
    left['_source_row'] = range(1, len(left) + 1)
    right['_source_row'] = range(1, len(right) + 1)
    left_groups, right_groups = grouped(left, keys), grouped(right, keys)
    for how in ['inner', 'left']:
        merged = left.merge(right, on=keys, how=how, indicator=True, suffixes=('_left', '_right'), sort=False)
        pairs = [[int(row['_source_row_left']), clean(row['_source_row_right']), row['_merge']]
                 for row in merged.to_dict('records')]
        output_counts = merged.groupby(keys, dropna=False, sort=False).size().reset_index(name='count')
        output_groups = [{'key': [clean(row[k]) for k in keys], 'count': int(row['count'])}
                         for row in output_counts.to_dict('records')]
        answers.append({'id': case['id'], 'how': how, 'count': len(merged), 'pairs': pairs,
                        'leftGroups': left_groups, 'rightGroups': right_groups, 'outputGroups': output_groups})

json.dump({'python': platform.python_version(), 'pandas': pd.__version__, 'answers': answers}, sys.stdout, allow_nan=False)
