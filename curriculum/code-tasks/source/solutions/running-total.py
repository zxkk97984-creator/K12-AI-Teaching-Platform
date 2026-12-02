def running_total(numbers):
    total = 0
    output = []
    for number in numbers:
        total += number
        output.append(total)
    return output
