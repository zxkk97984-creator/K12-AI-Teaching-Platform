def min_max_scale(numbers):
    low, high = min(numbers), max(numbers)
    if low == high:
        return [0 for _ in numbers]
    return [(number - low) * 100 // (high - low) for number in numbers]
