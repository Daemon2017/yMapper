from flask import Flask, request, jsonify
from flask_cors import CORS
from waitress import serve

import db
import utils

app = Flask(__name__)
cors = CORS(app)


def get_bool_arg(arg_name, default='true'):
    return request.args.get(arg_name, default).lower() == 'true'


@app.route('/list', methods=['GET'])
def get_list():
    print(f'Processing GET /list...')
    response = db.select_list()
    if not response:
        return jsonify(), 200
    return jsonify(response)


@app.route('/parent', methods=['GET'])
def get_parent():
    snp = request.args.get('snp', '').strip()
    if not snp:
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing GET /parent for snp={snp}...')
    response = db.select_parent(snp)
    if not response:
        return jsonify(), 200
    return jsonify(response)


@app.route('/centroids/geography', methods=['GET'])
def get_centroids_geography_route():
    snps = utils.parse_snps_list(request.args.get('snp', ''))
    size = request.args.get('size')
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([snps, size]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing GET /centroids/geography for snps={snps}, size={size}, confirmed={is_confirmed}...')
    response = db.select_centroids_geography(snps, size, is_confirmed)
    if not response:
        return jsonify(), 200

    return jsonify(utils.process_centroids(response, group_mode=False))


@app.route('/centroids/dispersion', methods=['GET'])
def get_centroids_dispersion():
    snps = utils.parse_snps_list(request.args.get('snp', ''))
    size = request.args.get('size')
    group_mode = request.args.get('group', 'combined').lower()
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([snps, size]):
        return jsonify({"error": "Missing parameters"}), 400
    print(
        f'Processing GET /centroids/dispersion for snps={snps}, size={size}, group_mode={group_mode}, confirmed={is_confirmed}...')
    response = db.select_centroids_dispersion(snps, size, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_centroids(response, group_mode))


@app.route('/centroids/homeland', methods=['GET'])
def get_centroids_homeland():
    snps = utils.parse_snps_list(request.args.get('snp', ''))
    size = request.args.get('size')
    is_confirmed = get_bool_arg('is_confirmed')
    use_stats = get_bool_arg('use_stats', default='false')
    try:
        target_coverage = float(request.args.get('target_coverage', 0.90))
        if not (0 < target_coverage <= 1.0):
            target_coverage = 0.90
    except ValueError:
        target_coverage = 0.90
    if not all([snps, size]):
        return jsonify({"error": "Missing parameters"}), 400
    print(
        f'Processing GET /centroids/homeland for snps={snps}, size={size}, confirmed={is_confirmed}, use_stats={use_stats}, target_coverage={target_coverage}...')
    response = db.select_homeland(snps, size, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.calculate_homeland(response, use_stats=use_stats, target_coverage=target_coverage))


@app.route('/centroids/union', methods=['POST'])
def get_centroids_union():
    body = request.get_json()
    args = request.args
    a_points, b_points, start, end, group, size, snp, exclude_snps = utils.get_input(args, body)
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([a_points, size, start, end]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing POST /centroids/union for size={size}, group={group}, confirmed={is_confirmed}...')
    response = db.select_centroids_union(a_points, b_points, size, start, end, snp, exclude_snps, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_centroids(response, group))


@app.route('/centroids/subtraction', methods=['POST'])
def get_centroids_subtraction():
    body = request.get_json()
    args = request.args
    a_points, b_points, start, end, group, size, snp, exclude_snps = utils.get_input(args, body)
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([a_points, b_points, size, start, end]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing POST /centroids/subtraction for size={size}, group={group}, confirmed={is_confirmed}...')
    response = db.select_centroids_subtraction(a_points, b_points, size, start, end, snp, exclude_snps, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_centroids(response, group))


@app.route('/centroids/intersection', methods=['POST'])
def get_centroids_intersection():
    body = request.get_json()
    args = request.args
    a_points, b_points, start, end, group, size, snp, exclude_snps = utils.get_input(args, body)
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([a_points, b_points, size, start, end]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing POST /centroids/intersection for size={size}, group={group}, confirmed={is_confirmed}...')
    response = db.select_centroids_intersection(a_points, b_points, size, start, end, snp, exclude_snps, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_centroids(response, group))


@app.route('/centroids/xor', methods=['POST'])
def get_centroids_xor():
    body = request.get_json()
    args = request.args
    a_points, b_points, start, end, group, size, snp, exclude_snps = utils.get_input(args, body)
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([a_points, b_points, size, start, end]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing POST /centroids/xor for size={size}, group={group}, confirmed={is_confirmed}...')
    response = db.select_centroids_xor(a_points, b_points, size, start, end, snp, exclude_snps, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_centroids(response, group))


@app.route('/centroids/max', methods=['GET'])
def get_centroids_max():
    start = request.args.get('start')
    end = request.args.get('end')
    size = request.args.get('size')
    group_mode = request.args.get('group', 'combined').lower()
    snps = utils.parse_snps_list(request.args.get('snp', ''))
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([start, end, size]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing GET /centroids/max for size={size}, group_mode={group_mode}, confirmed={is_confirmed}...')
    response = db.select_max(start, end, size, snps, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_max_centroids(response, group_mode))


@app.route('/centroids/correlation', methods=['GET'])
def get_centroids_correlation_route():
    snps = utils.parse_snps_list(request.args.get('snp', ''))
    size = request.args.get('size')
    start = request.args.get('start')
    end = request.args.get('end')
    group_mode = request.args.get('group', 'combined').lower()
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([snps, size, start, end]):
        return jsonify({"error": "Missing parameters"}), 400
    print(
        f'Processing GET /centroids/correlation for snps={snps}, size={size}, group_mode={group_mode}, confirmed={is_confirmed}...')
    response = db.select_centroids_correlation(snps, size, start, end, is_confirmed)
    return jsonify(utils.process_correlation_centroids(response, group_mode))


@app.route('/centroids/depth', methods=['GET'])
def get_centroids_depth():
    snps = utils.parse_snps_list(request.args.get('snp', ''))
    size = request.args.get('size')
    is_confirmed = get_bool_arg('is_confirmed')
    if not all([snps, size]):
        return jsonify({"error": "Missing parameters"}), 400
    print(f'Processing GET /centroids/depth for snps={snps}, size={size},confirmed={is_confirmed}...')
    response = db.select_centroids_depth(snps, size, is_confirmed)
    if not response:
        return jsonify(), 200
    return jsonify(utils.process_centroids(response, group_mode='grouped'))


@app.teardown_appcontext
def shutdown_session(exception=None):
    db.Session.remove()


if __name__ == '__main__':
    print('yMapper ready!')
    try:
        serve(app,
              host='0.0.0.0',
              port=8080)
    except (KeyboardInterrupt, SystemExit):
        print("Stopping yMapper...")
    finally:
        print("Closing YDB resources...")
        db.stop_pool()
        print('yMapper stopped.')
