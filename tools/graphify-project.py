"""Local architecture graph. Run with the Python environment containing graphify.

dist contains editable sources here, despite Graphify's default dist exclusion.
No remote LLM/API calls; documentation semantics are supplied by the skill.
"""
import json
from pathlib import Path
import sys

from graphify.detect import detect, save_manifest
from graphify.extract import extract
from graphify.build import build_from_json
from graphify.cluster import cluster, score_all
from graphify.analyze import god_nodes, surprising_connections, suggest_questions
from graphify.export import to_json
from graphify.report import generate


def main():
    root = Path(__file__).resolve().parent.parent
    out = root / 'graphify-out'
    out.mkdir(exist_ok=True)
    excluded = ['server/', '.openai/', 'graph-react.js', 'input-react.js',
                'brand-assets.js', 'sw.js', 'operation-rates-data.js',
                'catalog.js', 'purchases-data.js', 'production-catalog.js']
    files = []
    for folder in ('dist', 'worker', 'react'):
        found = detect(root / folder, extra_excludes=excluded, cache_root=root)
        files.extend(Path(p) for p in found['files']['code']
                     if Path(p).suffix in ('.js', '.jsx', '.cjs', '.mjs'))
    files.extend(root.glob('*.cjs'))
    files = sorted(set(files))
    docs = [root / name for name in ('README.txt', 'ARCHITECTURE.txt', 'OPTIMIZATION.txt')]
    detection = {'files': {'code': [str(p) for p in files],
                           'document': [str(p) for p in docs]},
                 'total_files': len(files) + len(docs),
                 'total_words': sum(len(p.read_text(encoding='utf-8').split()) for p in files + docs),
                 'scan_root': str(root)}
    (out / '.graphify_root').write_text(str(root), encoding='utf-8')
    (out / '.graphify_python').write_text(sys.executable, encoding='utf-8')
    ast = extract(files, cache_root=root, root=root, parallel=False)
    # Script tags describe the browser's real dependencies, absent from JS imports.
    import re
    html = (root / 'dist/index.html').read_text(encoding='utf-8')
    index_id = 'dist_index'
    ast['nodes'].append({'id': index_id, 'label': 'index.html', 'file_type': 'code',
                         'source_file': 'dist/index.html', '_origin': 'ast'})
    file_nodes = {n['source_file'].replace('\\', '/'): n['id'] for n in ast['nodes']
                  if n.get('source_file') and n.get('label', '').endswith(('.js', '.jsx', '.cjs'))}
    for script in re.findall(r'<script src="([^"]+)"', html):
        target = file_nodes.get('dist/' + script)
        if target:
            ast['edges'].append({'source': index_id, 'target': target, 'relation': 'loads',
                'confidence': 'EXTRACTED', 'confidence_score': 1.0,
                'source_file': 'dist/index.html', '_origin': 'ast'})
    semantic_path = out / 'documentation.json'
    semantic = json.loads(semantic_path.read_text(encoding='utf-8')) if semantic_path.exists() else {'nodes': [], 'edges': []}
    # Refuse stale/partial documentation rather than presenting it as current.
    import hashlib
    expected = semantic.get('source_hashes', {})
    stale = [str(p) for p in docs if expected.get(str(p)) != hashlib.sha256(p.read_bytes()).hexdigest()]
    if stale:
        print('Documentation semantics missing/stale; AST graph only. Refresh via $graphify: ' + ', '.join(stale))
        semantic = {'nodes': [], 'edges': []}
    for item in semantic['nodes'] + semantic['edges']:
        item['_origin'] = 'semantic'
    extraction = {**ast, 'nodes': ast['nodes'] + semantic['nodes'],
                  'edges': ast['edges'] + semantic['edges'],
                  'hyperedges': semantic.get('hyperedges', [])}
    graph = build_from_json(extraction, root=str(root), directed=True)
    if not graph.number_of_nodes():
        raise RuntimeError('Empty graph')
    communities = cluster(graph)
    labels = {}
    for cid, members in communities.items():
        from collections import Counter
        common = Counter(Path(graph.nodes[n].get('source_file', 'unknown')).stem for n in members)
        labels[cid] = ' / '.join(name for name, _ in common.most_common(2))
    if not to_json(graph, communities, str(out / 'graph.json'),
                   community_labels=labels, force='--force' in sys.argv):
        raise RuntimeError('Graph shrink refused. Use --force only after reviewing removed nodes.')
    gods = god_nodes(graph)
    surprises = surprising_connections(graph, communities)
    questions = suggest_questions(graph, communities, labels)
    report = generate(graph, communities, score_all(graph, communities), labels,
                      gods, surprises, detection, {'input': 0, 'output': 0}, str(root),
                      suggested_questions=questions)
    report = report.replace('Token cost: 0 input · 0 output',
                            'Token cost: unavailable (agent usage is not exposed; AST runs locally)')
    (out / 'GRAPH_REPORT.md').write_text(report, encoding='utf-8')
    (out / '.graphify_labels.json').write_text(json.dumps(labels, ensure_ascii=False), encoding='utf-8')
    (out / '.graphify_extract.json').write_text(json.dumps(extraction, ensure_ascii=False), encoding='utf-8')
    from graphify.diagnostics import diagnose_extraction, format_diagnostic_report
    health = diagnose_extraction(extraction, directed=True, root=str(root))
    (out / 'GRAPH_HEALTH.txt').write_text(format_diagnostic_report(health), encoding='utf-8')
    (out / '.graphify_analysis.json').write_text(json.dumps({'gods': gods, 'surprises': surprises,
        'communities': communities}, ensure_ascii=False), encoding='utf-8')
    save_manifest({'code': [str(p) for p in files]}, root=str(root))
    print(f'{len(files)} code files; {graph.number_of_nodes()} nodes; {graph.number_of_edges()} edges; {len(communities)} communities')


if __name__ == '__main__':
    main()
