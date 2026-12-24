class RandomPicker {
    constructor(items = []) {
        this.original = Array.isArray(items) ? items.slice() : [];
        this.reset();
    }

    reset() {
        this.pool = this.original.slice(); // 复制一份数组
    }

    pick() {
        if (this.pool.length === 0) {
            // 全部取完后自动重置
            this.reset();
        }

        if (this.pool.length === 0) return null; // 处理空数组情况

        const index = Math.floor(Math.random() * this.pool.length);
        const item = this.pool.splice(index, 1)[0]; // 删除并返回该元素
        return item;
    }

    setItems(newItems) {
        this.original = Array.isArray(newItems) ? newItems.slice() : [];
        this.reset();
    }
}

export default RandomPicker;