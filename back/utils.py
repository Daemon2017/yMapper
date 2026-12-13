import math
import re

import numpy as np
import pandas as pd


def parse_snps_list(raw_snp):
    if not raw_snp:
        return []
    return [s.strip() for s in re.split(r'[,\s]+', str(raw_snp)) if s.strip()]


def get_input(args, body):
    a_points = body.get('a_points')
    b_points = body.get('b_points')
    size = args.get('size')
    start = args.get('start')
    end = args.get('end')
    group_mode = args.get('group', 'combined').lower()
    include_snps = parse_snps_list(args.get('snp', ''))
    exclude_snps = parse_snps_list(args.get('exclude_snps', ''))
    return a_points, b_points, start, end, group_mode, size, include_snps, exclude_snps


def process_centroids(response, group_mode):
    df = pd.DataFrame.from_records(response)
    if 'centroids' not in df.columns or 'snp' not in df.columns:
        return []
    df = df.explode('centroids').rename(columns={'centroids': 'centroid'})
    if group_mode == 'grouped':
        df = df.groupby('centroid')['snp'].nunique().reset_index() \
            .groupby('snp')['centroid'].agg(list).reset_index() \
            .rename(columns={'snp': 'level', 'centroid': 'centroids'}) \
            .sort_values(by='level', ascending=False)
    elif group_mode == 'combined':
        df = df.groupby('centroid')['snp'].apply(lambda x: tuple(sorted(set(x)))).reset_index() \
            .groupby('snp')['centroid'].agg(list).reset_index() \
            .rename(columns={'snp': 'snps', 'centroid': 'centroids'})
        df = df.assign(snps_len=df['snps'].str.len()) \
            .sort_values(by='snps_len', ascending=False) \
            .drop(columns=['snps_len'])
        df['snps'] = df['snps'].apply(lambda x: ", ".join(x))
    else:
        df = df.groupby('snp')['centroid'].agg(list).reset_index() \
            .rename(columns={'snp': 'snps', 'centroid': 'centroids'})
        df['count'] = df['centroids'].str.len()
        df = df.sort_values(by='count', ascending=False).drop(columns=['count'])
    records = df.to_dict(orient='records')
    if group_mode == 'grouped':
        return _collapse_overflow_to_others(records, label_key='level')
    return records[:100]


def process_max_centroids(response, group):
    if not response:
        return []
    df = pd.DataFrame.from_records(response)
    if group:
        winners = df.sort_values(by=['sons_count'], ascending=False) \
            .groupby('h3_index').head(1)
        final_groups = winners.groupby('sons_count')['h3_index'].agg(list).reset_index()
        result = []
        for _, row in final_groups.iterrows():
            lvl = int(row['sons_count'])
            result.append({
                'level': lvl,
                'centroids': row['h3_index'],
                'snps': f"Max Sons: {lvl}"
            })
        sorted_res = sorted(result, key=lambda x: x['level'], reverse=True)
        return _collapse_overflow_to_others(sorted_res, label_key='level')
    else:
        df = df.sample(frac=1).reset_index(drop=True)
        idx_winners = df.sort_values(by='sons_count', ascending=False) \
            .groupby('h3_index').head(1)
        result_df = idx_winners.groupby('snp')['h3_index'] \
            .agg(list).reset_index() \
            .rename(columns={'snp': 'snps', 'h3_index': 'centroids'})
        result_df['count'] = result_df['centroids'].str.len()
        return result_df.sort_values(by='count', ascending=False) \
            .drop(columns=['count']) \
            .head(100).to_dict(orient='records')


def _rarefied_richness(counts, n_sub):
    N = sum(counts)
    if N < n_sub:
        return None, None
    if n_sub <= 0:
        return 0.0, 0.0
    if n_sub == 1:
        return 1.0, 0.0
    if n_sub == N:
        return float(sum(1 for c in counts if c > 0)), 0.0
    log_denom = math.lgamma(N + 1) - math.lgamma(N - n_sub + 1)

    def prob_none(removed):
        if N - removed < n_sub:
            return 0.0
        log_num = math.lgamma(N - removed + 1) - math.lgamma(N - removed - n_sub + 1)
        return math.exp(log_num - log_denom)

    p = [prob_none(n_i) for n_i in counts]
    expected_s = sum(1.0 - pi for pi in p)
    var_s = sum(pi * (1.0 - pi) for pi in p)
    k = len(counts)
    for i in range(k):
        for j in range(i + 1, k):
            p_ij = prob_none(counts[i] + counts[j])
            var_s += 2.0 * (p_ij - p[i] * p[j])
    return expected_s, max(0.0, var_s)


def _sample_coverage(counts):
    N = sum(counts)
    if N <= 1:
        return 0.0
    f1 = sum(1 for c in counts if c == 1)
    if f1 == 0:
        return 1.0
    f2 = sum(1 for c in counts if c == 2)
    denom = (N - 1) * f1 + 2 * f2
    if denom == 0:
        return 0.0
    c_hat = 1.0 - (f1 / N) * (((N - 1) * f1) / denom)
    return max(0.0, min(1.0, c_hat))


def _expected_coverage_m(counts, m):
    N = sum(counts)
    if m <= 0 or N <= 0:
        return 0.0
    if m >= N:
        return _sample_coverage(counts)
    log_denom = math.lgamma(N) - math.lgamma(N - m)
    missing_prob = 0.0
    for c_j in counts:
        if c_j <= 0:
            continue
        if N - c_j >= m:
            log_num = math.lgamma(N - c_j + 1) - math.lgamma(N - c_j - m + 1)
            ratio = math.exp(log_num - log_denom)
            missing_prob += (c_j / N) * ratio
    return max(0.0, min(1.0, 1.0 - missing_prob))


def _coverage_based_rarefaction(counts, target_coverage=0.90):
    N = sum(counts)
    c_full = _sample_coverage(counts)
    if N <= 1 or c_full < target_coverage:
        return {
            'sufficient': False,
            'coverage': c_full,
            'm_sub': None,
            'expected_s': None,
            'expected_s_var': None
        }
    prev_m = 0
    prev_c = 0.0
    chosen_m = N
    chosen_c = c_full
    for m in range(1, N + 1):
        c_m = _expected_coverage_m(counts, m)
        if c_m >= target_coverage:
            chosen_m = m
            chosen_c = c_m
            break
        prev_m = m
        prev_c = c_m
    if chosen_m == 1:
        s1, v1 = _rarefied_richness(counts, 1)
        frac = target_coverage / chosen_c if chosen_c > 0 else 1.0
        m_interp = frac * 1.0
        exp_s = frac * s1
        var_s = (frac ** 2) * v1
    elif chosen_c > prev_c:
        frac = (target_coverage - prev_c) / (chosen_c - prev_c)
        frac = max(0.0, min(1.0, frac))
        s_prev, v_prev = _rarefied_richness(counts, prev_m)
        s_curr, v_curr = _rarefied_richness(counts, chosen_m)
        m_interp = prev_m + frac * (chosen_m - prev_m)
        exp_s = s_prev + frac * (s_curr - s_prev)
        var_s = v_prev + frac * (v_curr - v_prev)
    else:
        exp_s, var_s = _rarefied_richness(counts, chosen_m)
        m_interp = float(chosen_m)
    return {
        'sufficient': True,
        'coverage': float(target_coverage),
        'm_sub': float(m_interp),
        'expected_s': float(exp_s),
        'expected_s_var': float(max(0.0, var_s))
    }


def calculate_homeland(response, use_stats=False, target_coverage=0.90):
    if not response:
        return []
    df = pd.DataFrame(response)
    df['actual_branches'] = df['sons_info'].str.len()
    df['min_dt'] = df['sons_info'].apply(lambda x: min(s['dt'] for s in x) if x else 0)
    df['tmrca_score'] = 1 / np.log1p(df['min_dt'] + 1)
    insufficient_entry = None
    if use_stats:
        df['counts_list'] = df['sons_info'].apply(lambda x: [s.get('count', 1) for s in x])
        cov_stats = df['counts_list'].apply(
            lambda c: _coverage_based_rarefaction(c, target_coverage=target_coverage)
        )
        df['sufficient'] = cov_stats.apply(lambda x: x['sufficient'])
        df['coverage'] = cov_stats.apply(lambda x: x['coverage'])
        df['rarefaction_n'] = cov_stats.apply(lambda x: x['m_sub'])
        df['expected_s'] = cov_stats.apply(lambda x: x['expected_s'])
        df['expected_s_var'] = cov_stats.apply(lambda x: x['expected_s_var'])
        df_insufficient = df[~df['sufficient']].copy()
        if not df_insufficient.empty:
            insufficient_entry = {
                'level': 'Insufficient data',
                'centroids': df_insufficient['h3_index'].tolist(),
                'coverage': float(df_insufficient['coverage'].mean()),
                'target_coverage': float(target_coverage),
                'actual_branches': float(df_insufficient['actual_branches'].mean()),
                'vavilov_score': None,
                'tmrca_score': float(df_insufficient['tmrca_score'].mean()),
                'rarefaction_n': None,
                'expected_s': None,
                'expected_s_std': None
            }
        df = df[df['sufficient']].copy()
        if df.empty:
            return [insufficient_entry] if insufficient_entry else []
        df['vavilov_score'] = np.log1p(df['expected_s'])
    else:
        df['vavilov_score'] = np.log1p(df['actual_branches'])
        df['rarefaction_n'] = None
    df['total_score'] = df['vavilov_score'] * df['tmrca_score']
    max_score = df['total_score'].max()
    if max_score == 0:
        return [insufficient_entry] if insufficient_entry else []
    df['level'] = ((df['total_score'] / max_score) * 100).round(2)
    agg_dict = {
        'h3_index': list,
        'vavilov_score': 'mean',
        'tmrca_score': 'mean',
        'actual_branches': 'mean'
    }
    if use_stats:
        agg_dict['coverage'] = 'mean'
        agg_dict['rarefaction_n'] = 'mean'
        agg_dict['expected_s'] = 'mean'
        agg_dict['expected_s_var'] = 'mean'
    df = df.groupby('level') \
        .agg(agg_dict).reset_index() \
        .rename(columns={'h3_index': 'centroids'}) \
        .sort_values(by='level', ascending=False)
    if use_stats:
        df['expected_s_std'] = np.sqrt(df['expected_s_var'])
        df['target_coverage'] = float(target_coverage)
    records = df.to_dict(orient='records')
    records = _collapse_overflow_to_others(records, label_key='level')
    if insufficient_entry:
        records.append(insufficient_entry)
    return records


def process_correlation_centroids(response, group_mode):
    if not response:
        return []
    df = pd.DataFrame(response)
    df['intersection'] = df['jaccard_metrics'].apply(lambda x: x['intersection_count'])
    df['union'] = df['jaccard_metrics'].apply(lambda x: x['union_count'])
    df['correlation'] = (df['intersection'] / df['union']).round(4)
    df = df[df['correlation'] >= 0.25]
    if df.empty:
        return []
    df_top_100 = df.sort_values(by='correlation', ascending=False).head(100)
    if group_mode == 'grouped':
        df_exploded = df_top_100.explode('centroids')
        counts = df_exploded.groupby('centroids').size().reset_index(name='frequency')
        max_freq = counts['frequency'].max()
        counts['level'] = ((counts['frequency'] / max_freq) * 100).round(2) if max_freq > 0 else 0.0
        final_groups = counts.groupby('level')['centroids'].agg(list).reset_index()
        result = []
        for _, row in final_groups.iterrows():
            lvl = float(row['level'])
            result.append({
                'level': lvl,
                'centroids': row['centroids'],
                'snps': f"Correlation Intensity: {lvl}%"
            })
        sorted_res = sorted(result, key=lambda x: x['level'], reverse=True)
        return _collapse_overflow_to_others(sorted_res, label_key='level')
    elif group_mode == 'combined':
        records = []
        for _, row in df_top_100.iterrows():
            for c in row['centroids']:
                records.append({'snp': f"{row['snp']} (r={row['correlation']})", 'centroid': c})
        if not records:
            return []
        comb_df = pd.DataFrame(records)
        comb_df = comb_df.groupby('centroid')['snp'].apply(lambda x: ", ".join(sorted(set(x)))).reset_index()
        comb_df = comb_df.groupby('snp')['centroid'].agg(list).reset_index() \
            .rename(columns={'snp': 'snps', 'centroid': 'centroids'})
        return comb_df.to_dict(orient='records')
    else:
        result = []
        for _, row in df_top_100.iterrows():
            result.append({
                'snps': f"{row['snp']} (r={row['correlation']})",
                'centroids': row['centroids']
            })
        return result


def _collapse_overflow_to_others(records, label_key='level', other_label='Others'):
    if len(records) <= 100:
        return records
    top_99 = records[:99]
    overflow = records[99:]
    other_centroids = []
    seen = set()
    for item in overflow:
        for c in item.get('centroids', []):
            if c not in seen:
                seen.add(c)
                other_centroids.append(c)
    other_entry = {
        label_key: other_label,
        'centroids': other_centroids
    }
    if 'vavilov_score' in overflow[0] and overflow[0]['vavilov_score'] is not None:
        other_entry['vavilov_score'] = float(np.mean([x['vavilov_score'] for x in overflow]))
        other_entry['tmrca_score'] = float(np.mean([x['tmrca_score'] for x in overflow]))
    if 'actual_branches' in overflow[0] and overflow[0]['actual_branches'] is not None:
        other_entry['actual_branches'] = float(np.mean([x['actual_branches'] for x in overflow]))
    if 'coverage' in overflow[0] and overflow[0]['coverage'] is not None:
        other_entry['coverage'] = float(np.mean([x['coverage'] for x in overflow]))
    if 'target_coverage' in overflow[0] and overflow[0]['target_coverage'] is not None:
        other_entry['target_coverage'] = overflow[0]['target_coverage']
    if 'rarefaction_n' in overflow[0] and overflow[0]['rarefaction_n'] is not None:
        other_entry['rarefaction_n'] = float(np.mean([x['rarefaction_n'] for x in overflow]))
    if 'expected_s' in overflow[0] and overflow[0]['expected_s'] is not None:
        other_entry['expected_s'] = float(np.mean([x['expected_s'] for x in overflow]))
    if 'expected_s_var' in overflow[0] and overflow[0]['expected_s_var'] is not None:
        other_entry['expected_s_std'] = math.sqrt(float(np.mean([x['expected_s_var'] for x in overflow])))
    return top_99 + [other_entry]
