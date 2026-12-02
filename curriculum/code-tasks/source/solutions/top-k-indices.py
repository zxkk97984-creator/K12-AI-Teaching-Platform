def top_k_indices(values, k):
    order = sorted(range(len(values)), key=lambda index: (-values[index], index))
    return order[:k]
