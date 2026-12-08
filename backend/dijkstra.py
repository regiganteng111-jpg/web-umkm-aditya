"""
Mesin Algoritma Dijkstra Murni untuk SigerGreen Logistics Bandar Lampung
Menggunakan Priority Queue (Min-Heap) dengan trace langkah demi langkah,
perhitungan ongkos kirim berbasis ruas jalan, dan estimasi penghematan emisi CO2.
"""

import heapq
import math
from typing import Any, Dict, List, Optional, Tuple

from backend.config import CO2_EMISSION_FACTOR_KG_PER_KM, TRAFFIC_FACTOR_MAP

INF = float("inf")


def _clean_num(val: float) -> Any:
    return int(val) if val == int(val) else round(val, 2)


def build_adjacency_list(
    nodes: List[Dict[str, Any]],
    edges: List[Dict[str, Any]],
) -> Tuple[Dict[int, Dict[str, Any]], Dict[int, List[Dict[str, Any]]]]:
    node_map: Dict[int, Dict[str, Any]] = {int(n["id"]): dict(n) for n in nodes}
    adj: Dict[int, List[Dict[str, Any]]] = {nid: [] for nid in node_map}
    seen_directed = set()

    for edge in edges:
        if edge.get("is_deleted"):
            continue
        u = int(edge["jalur_awal_id"])
        v = int(edge["jalur_akhir_id"])
        if u not in node_map or v not in node_map or u == v:
            continue

        jarak_km = float(edge["jarak_km"])
        harga_per_kg = int(edge.get("harga_per_kg", 200))
        status_lalin = str(edge.get("status_lalu_lintas") or "Lancar")
        faktor_lalin = TRAFFIC_FACTOR_MAP.get(status_lalin, 1.0)
        bobot_efektif = round(jarak_km * faktor_lalin, 6)

        for src, dst in ((u, v), (v, u)):
            key = (src, dst, edge.get("id"))
            if key in seen_directed:
                continue
            seen_directed.add(key)
            adj[src].append(
                {
                    "edge_id": edge.get("id"),
                    "to": dst,
                    "nama_ruas_jalan": edge.get("nama_ruas_jalan", ""),
                    "jarak_km": jarak_km,
                    "harga_per_kg": harga_per_kg,
                    "status_lalu_lintas": status_lalin,
                    "faktor_lalin": faktor_lalin,
                    "bobot_efektif": bobot_efektif,
                }
            )

    for nid in adj:
        adj[nid].sort(key=lambda e: e["to"])

    return node_map, adj


def _format_distances(distances: Dict[int, float]) -> Dict[str, Any]:
    return {
        str(nid): "∞" if distances[nid] == INF else _clean_num(distances[nid])
        for nid in sorted(distances.keys())
    }


def _find_non_optimal_baseline(
    adj: Dict[int, List[Dict[str, Any]]],
    start_id: int,
    end_id: int,
    optimal_km: float,
) -> Dict[str, Any]:
    """
    Temukan jalur alternatif koridor langsung dengan hop minimal (atau hop+1 jika jalur tunggal)
    sebagai pembanding rute tanpa optimasi Dijkstra.
    Pada studi kasus Bandar Lampung (Node 1 -> Node 6):
      - Rute Optimal Dijkstra : 1 -> 3 -> 5 -> 6 = 20 km
      - Rute Memutar 3-hop    : 1 -> 2 -> 4 -> 6 = 31 km (hemat 11 km = 2,31 kg CO2)
    """
    if start_id == end_id:
        return {"path": [start_id], "jarak_km": 0.0}

    simple_paths: List[Tuple[List[int], float]] = []

    def dfs(curr: int, path: List[int], total_km: float, max_depth: int) -> None:
        if len(simple_paths) >= 500:
            return
        if curr == end_id:
            simple_paths.append((list(path), round(total_km, 4)))
            return
        if len(path) - 1 >= max_depth:
            return
        for edge in adj.get(curr, []):
            nxt = edge["to"]
            if nxt not in path:
                path.append(nxt)
                dfs(nxt, path, total_km + edge["jarak_km"], max_depth)
                path.pop()

    dfs(start_id, [start_id], 0.0, max_depth=min(len(adj), 8))
    if not simple_paths:
        return {"path": [start_id, end_id], "jarak_km": optimal_km}

    min_hops = min(len(p) - 1 for p, _ in simple_paths)
    direct_paths = [(p, d) for p, d in simple_paths if (len(p) - 1) == min_hops]
    alt_path, alt_km = max(direct_paths, key=lambda item: item[1])

    if alt_km <= optimal_km:
        wider = [(p, d) for p, d in simple_paths if (len(p) - 1) <= min_hops + 1]
        if wider:
            alt_path, alt_km = max(wider, key=lambda item: item[1])

    return {"path": alt_path, "jarak_km": round(alt_km, 2)}


def run_dijkstra(
    nodes: List[Dict[str, Any]],
    edges: List[Dict[str, Any]],
    start_id: int,
    end_id: int,
    berat_kg: float = 1.0,
) -> Dict[str, Any]:
    start_id = int(start_id)
    end_id = int(end_id)
    node_map, adj = build_adjacency_list(nodes, edges)

    if start_id not in node_map or end_id not in node_map:
        raise ValueError("Hub asal atau hub tujuan tidak ditemukan dalam jaringan graf.")

    node_ids = sorted(node_map.keys())
    distances: Dict[int, float] = {nid: INF for nid in node_ids}
    distances[start_id] = 0.0
    parent: Dict[int, Optional[int]] = {nid: None for nid in node_ids}
    parent_edge: Dict[int, Optional[Dict[str, Any]]] = {nid: None for nid in node_ids}

    visited_order: List[int] = []
    visited_set = set()
    iterations: List[Dict[str, Any]] = [
        {
            "langkah": 0,
            "node_aktif_id": start_id,
            "node_aktif_nama": node_map[start_id]["nama_hub"],
            "jarak_terpilih": 0,
            "distances": _format_distances(distances),
            "visited": [],
            "catatan": [f"Mulai di Node {start_id} ({node_map[start_id]['nama_hub']}): D[{start_id}] = 0, lainnya = ∞"],
        }
    ]

    pq: List[Tuple[float, int]] = [(0.0, start_id)]
    step_num = 0

    while pq:
        curr_dist, u = heapq.heappop(pq)
        if u in visited_set:
            continue

        step_num += 1
        visited_set.add(u)
        visited_order.append(u)
        notes: List[str] = []

        if u == end_id:
            notes.append(
                f"Tiba di Tujuan Node {u} ({node_map[u]['nama_hub']}) [Jarak {_clean_num(curr_dist)} km]. Perhitungan selesai."
            )
            iterations.append(
                {
                    "langkah": step_num,
                    "node_aktif_id": u,
                    "node_aktif_nama": node_map[u]["nama_hub"],
                    "jarak_terpilih": _clean_num(curr_dist),
                    "distances": _format_distances(distances),
                    "visited": list(visited_order),
                    "catatan": notes,
                }
            )
            break

        for edge in adj.get(u, []):
            v = edge["to"]
            if v in visited_set:
                continue
            w = edge["bobot_efektif"]
            candidate = round(curr_dist + w, 6)
            old_dist = distances[v]
            v_name = node_map[v]["nama_hub"]
            ruas = edge["nama_ruas_jalan"]
            if candidate < old_dist:
                distances[v] = candidate
                parent[v] = u
                parent_edge[v] = edge
                heapq.heappush(pq, (candidate, v))
                old_lbl = "∞" if old_dist == INF else f"{_clean_num(old_dist)} km"
                notes.append(
                    f"Ke Node {v} ({v_name}) via {ruas}: {old_lbl} -> {_clean_num(candidate)} km"
                )
            else:
                notes.append(
                    f"Ke Node {v} ({v_name}) via {ruas}: tetap {_clean_num(old_dist)} km (lebih pendek dari {_clean_num(candidate)} km)"
                )

        if not notes:
            notes.append("Seluruh hub tetangga telah dikunjungi.")

        iterations.append(
            {
                "langkah": step_num,
                "node_aktif_id": u,
                "node_aktif_nama": node_map[u]["nama_hub"],
                "jarak_terpilih": _clean_num(curr_dist),
                "distances": _format_distances(distances),
                "visited": list(visited_order),
                "catatan": notes,
            }
        )

    if distances[end_id] == INF:
        raise ValueError(
            f"Tidak ada rute tersedia antara {node_map[start_id]['nama_hub']} dan {node_map[end_id]['nama_hub']}."
        )

    path_ids: List[int] = []
    curr: Optional[int] = end_id
    while curr is not None:
        path_ids.append(curr)
        curr = parent[curr]
    path_ids.reverse()

    segments: List[Dict[str, Any]] = []
    jarak_optimal_km = 0.0
    tarif_per_kg_sum = 0.0

    for idx in range(len(path_ids) - 1):
        u = path_ids[idx]
        v = path_ids[idx + 1]
        edge_used = parent_edge[v]
        if edge_used is None:
            continue
        seg_km = float(edge_used["jarak_km"])
        seg_rate = int(edge_used["harga_per_kg"])
        jarak_optimal_km += seg_km
        tarif_per_kg_sum += seg_km * seg_rate
        segments.append(
            {
                "edge_id": edge_used["edge_id"],
                "dari_id": u,
                "dari_nama": node_map[u]["nama_hub"],
                "ke_id": v,
                "ke_nama": node_map[v]["nama_hub"],
                "nama_ruas_jalan": edge_used["nama_ruas_jalan"],
                "jarak_km": round(seg_km, 2),
                "harga_per_kg": seg_rate,
                "status_lalu_lintas": edge_used["status_lalu_lintas"],
            }
        )

    jarak_optimal_km = round(jarak_optimal_km, 2)
    berat_tagih = max(1, math.ceil(float(berat_kg))) if float(berat_kg) > 0 else 1
    ongkir_total = int(round(berat_tagih * tarif_per_kg_sum))

    baseline = _find_non_optimal_baseline(adj, start_id, end_id, jarak_optimal_km)
    jarak_non_optimal_km = round(float(baseline["jarak_km"]), 2)
    jarak_hemat_km = round(max(0.0, jarak_non_optimal_km - jarak_optimal_km), 2)
    efisiensi_persen = (
        round((jarak_hemat_km / jarak_non_optimal_km) * 100.0, 1)
        if jarak_non_optimal_km > 0
        else 0.0
    )
    co2_dihemat_kg = round(jarak_hemat_km * CO2_EMISSION_FACTOR_KG_PER_KM, 2)

    route_nodes = [
        {
            "id": nid,
            "kode_node": node_map[nid]["kode_node"],
            "nama_hub": node_map[nid]["nama_hub"],
            "kecamatan": node_map[nid]["kecamatan"],
            "latitude": node_map[nid]["latitude"],
            "longitude": node_map[nid]["longitude"],
        }
        for nid in path_ids
    ]

    baseline_nodes = [
        {
            "id": nid,
            "kode_node": node_map[nid]["kode_node"],
            "nama_hub": node_map[nid]["nama_hub"],
        }
        for nid in baseline["path"]
        if nid in node_map
    ]

    return {
        "start_id": start_id,
        "end_id": end_id,
        "berat_kg": float(berat_kg),
        "berat_tagih_kg": berat_tagih,
        "path_ids": path_ids,
        "route_nodes": route_nodes,
        "route_label": " ➔ ".join(f"{n['nama_hub']} (Node {n['id']})" for n in route_nodes),
        "segments": segments,
        "jarak_optimal_km": jarak_optimal_km,
        "bobot_efektif_total": round(distances[end_id], 2),
        "tarif_per_kg_total": int(round(tarif_per_kg_sum)),
        "ongkir_total": ongkir_total,
        "baseline_route": {
            "path_ids": baseline["path"],
            "nodes": baseline_nodes,
            "route_label": " ➔ ".join(f"{n['nama_hub']} (Node {n['id']})" for n in baseline_nodes),
            "jarak_km": jarak_non_optimal_km,
        },
        "green_impact": {
            "jarak_hemat_km": jarak_hemat_km,
            "efisiensi_persen": efisiensi_persen,
            "faktor_emisi_kg_per_km": CO2_EMISSION_FACTOR_KG_PER_KM,
            "co2_dihemat_kg": co2_dihemat_kg,
        },
        "iterations": iterations,
    }


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 3)
