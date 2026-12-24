import { reactive } from 'vue';

let seed = 0;

export const toastState = reactive({
    list: [],
});

function addToast(message, type = 'success', duration = 2000) {
    if (!message) return;

    // 最多同时保留 3 条，防止疯狂连点刷屏
    if (toastState.list.length >= 3) {
        const oldest = toastState.list.shift();
        if (oldest?.timer) clearTimeout(oldest.timer);
    }

    const id = ++seed;
    const item = { id, message, type, timer: null };

    item.timer = setTimeout(() => {
        removeToast(id);
    }, duration);

    toastState.list.push(item);
}

export function removeToast(id) {
    const idx = toastState.list.findIndex((t) => t.id === id);
    if (idx !== -1) {
        clearTimeout(toastState.list[idx].timer);
        toastState.list.splice(idx, 1);
    }
}

// 对外暴露极简调用方法
export const toast = {
    success: (msg, duration = 2000) => addToast(msg, 'success', duration),
    info: (msg, duration = 2000) => addToast(msg, 'info', duration),
    warning: (msg, duration = 2200) => addToast(msg, 'warning', duration),
    error: (msg, duration = 2500) => addToast(msg, 'error', duration),
    plain: (msg, duration = 2000) => addToast(msg, 'plain', duration), // 无图标纯文字，最像你截图
};