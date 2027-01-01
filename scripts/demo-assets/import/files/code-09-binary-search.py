"""Tìm kiếm nhị phân trên danh sách đã sắp xếp tăng dần."""


def lower_bound(items, target):
    """Vị trí đầu tiên có giá trị >= target."""
    low, high = 0, len(items)
    while low < high:
        mid = (low + high) // 2
        if items[mid] < target:
            low = mid + 1
        else:
            high = mid
    return low


def upper_bound(items, target):
    """Vị trí đầu tiên có giá trị > target."""
    low, high = 0, len(items)
    while low < high:
        mid = (low + high) // 2
        if items[mid] <= target:
            low = mid + 1
        else:
            high = mid
    return low


def binary_search(items, target):
    """Vị trí của target, hoặc -1 nếu không có."""
    index = lower_bound(items, target)
    return index if index < len(items) and items[index] == target else -1


def count(items, target):
    """Số lần target xuất hiện."""
    return upper_bound(items, target) - lower_bound(items, target)


if __name__ == "__main__":
    data = [1, 3, 3, 3, 7, 9, 12]
    assert binary_search(data, 7) == 4
    assert binary_search(data, 4) == -1
    assert lower_bound(data, 3) == 1 and upper_bound(data, 3) == 4
    assert count(data, 3) == 3 and count(data, 5) == 0
    assert binary_search([], 1) == -1
    print("Tất cả kiểm thử đều đạt")
