def basket_total(prices):
    total = 0
    for price in prices[1:]:
        total += price
    return total
