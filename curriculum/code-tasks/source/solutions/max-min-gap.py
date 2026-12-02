def max_min_gap(numbers):
    if not numbers:
        return 0
    return max(numbers) - min(numbers)
