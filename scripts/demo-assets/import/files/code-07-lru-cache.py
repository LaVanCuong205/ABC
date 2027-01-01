from collections import OrderedDict
from functools import wraps


class LRUCache:
    """Bộ nhớ đệm loại bỏ phần tử lâu không dùng nhất khi đầy."""

    def __init__(self, capacity: int = 128):
        if capacity <= 0:
            raise ValueError("capacity phải lớn hơn 0")
        self.capacity = capacity
        self._items: OrderedDict = OrderedDict()
        self.hits = 0
        self.misses = 0

    def get(self, key, default=None):
        if key not in self._items:
            self.misses += 1
            return default
        self._items.move_to_end(key)
        self.hits += 1
        return self._items[key]

    def put(self, key, value) -> None:
        self._items[key] = value
        self._items.move_to_end(key)
        if len(self._items) > self.capacity:
            self._items.popitem(last=False)

    @property
    def hit_rate(self) -> float:
        total = self.hits + self.misses
        return self.hits / total if total else 0.0

    def __len__(self) -> int:
        return len(self._items)


def memoize(capacity: int = 128):
    """Decorator ghi nhớ kết quả của hàm thuần theo tham số vị trí."""

    def decorator(func):
        cache = LRUCache(capacity)
        missing = object()

        @wraps(func)
        def wrapper(*args):
            value = cache.get(args, missing)
            if value is missing:
                value = func(*args)
                cache.put(args, value)
            return value

        wrapper.cache = cache
        return wrapper

    return decorator
