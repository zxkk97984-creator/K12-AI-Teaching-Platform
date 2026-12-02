def unique_in_order(numbers):
    seen = set()
    output = []
    for number in numbers:
        if number not in seen:
            seen.add(number)
            output.append(number)
    return output
