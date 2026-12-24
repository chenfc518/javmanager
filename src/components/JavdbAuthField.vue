<script>
import { ref } from 'vue';

// 模块级共享状态：在设置、添加视频、修改视频弹窗间实时同步
const javdbStatus = ref({ isLogin: false, username: '', error: '' });
let hasFetchedStatus = false;
</script>

<script setup>
import { onMounted, ref } from 'vue';
import { toast } from '../utils/toast.js';

const props = defineProps({
  label: {
    type: String,
    default: 'JavDB 账号授权',
  },
  onNotice: {
    type: Function,
    default: null,
  },
  showTip: {
    type: Boolean,
    default: false,
  },
});

const isLoggingInJavdb = ref(false);

function notify(msg, type = 'info') {
  if (props.onNotice) {
    props.onNotice(msg);
  } else if (type === 'success') {
    toast.success(msg);
  } else if (type === 'error') {
    toast.error(msg);
  } else {
    toast.info(msg);
  }
}

async function refreshJavdbStatus() {
  try {
    const res = await fetch(window.get_api_url('api/javdb/status'));
    const data = await res.json();
    if (data.success) {
      javdbStatus.value = {
        isLogin: Boolean(data.isLogin),
        username: data.username || '',
        error: data.error || '',
      };
      hasFetchedStatus = true;
    }
  } catch {}
}

async function handleJavdbLogin() {
  if (isLoggingInJavdb.value) return;
  isLoggingInJavdb.value = true;

  try {
    const res = await window.electronAPI?.openJavdbLoginWindow?.({
      forceRelogin: javdbStatus.value.isLogin,
    });
    if (res?.success) {
      notify('JavDB 登录成功！Cookie 已保存至本地。', 'success');
      await refreshJavdbStatus();
    } else if (res?.message && res.message !== '登录已取消') {
      notify(res.message, 'error');
    }
  } catch (err) {
    notify('打开登录窗口失败：' + (err?.message || '未知错误'), 'error');
  } finally {
    isLoggingInJavdb.value = false;
  }
}

onMounted(() => {
  if (!hasFetchedStatus) {
    refreshJavdbStatus();
  }
});

defineExpose({
  refresh: refreshJavdbStatus,
  status: javdbStatus,
});
</script>

<template>
  <div class="jdb-field">
    <label v-if="label" class="jdb-label">{{ label }}</label>
    <div class="jdb-auth-row">
      <div class="jdb-auth-box">
        <span
            class="jdb-status-dot"
            :class="{
            'is-ok': javdbStatus.isLogin,
            'is-err': !javdbStatus.isLogin && javdbStatus.error === '登录已过期'
          }"
        ></span>
        <span class="jdb-auth-text">
          {{
            javdbStatus.isLogin
                ? `已登录 (${javdbStatus.username || '有效'})`
                : javdbStatus.error === '登录已过期'
                    ? '登录已过期，请重新登录'
                    : '未登录（未登录时将自动优先使用 JavBus / Jav321）'
          }}
        </span>
      </div>

      <button
          type="button"
          class="jdb-pick-btn"
          :disabled="isLoggingInJavdb"
          @click="handleJavdbLogin"
      >
        <svg class="jdb-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
        <span>{{ javdbStatus.isLogin ? '重新登录' : '登录 JavDB' }}</span>
      </button>
    </div>

    <p v-if="showTip" class="jdb-tip">
      本应用会从 JavBus、Jav321、JavDB 抓取数据，JavDB 数据比较全，但需要登录才能抓取，您可以通过本应用登录 JavDB。本应用是一个本地应用，通过登录 JavDB 将您的 Cookie 保存在你的本地电脑，以方便抓取视频数据。频繁抓取数据可能会触发JavDB的访问频率限制，如果抓取失败，请多试几次。
    </p>
  </div>
</template>

<style scoped>
.jdb-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.jdb-label {
  font-size: 12px;
  font-weight: 500;
  color: #cbd5e1;
}

.jdb-auth-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.jdb-auth-box {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  background: #0e0f12;
  border: 1px solid #282b36;
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
}

.jdb-auth-text {
  font-size: 12px;
  color: #cbd5e1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.jdb-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #64748b;
  flex-shrink: 0;
}

.jdb-status-dot.is-ok {
  background: #10b981;
  box-shadow: 0 0 6px rgba(16, 185, 129, 0.5);
}

.jdb-status-dot.is-err {
  background: #f45873;
  box-shadow: 0 0 6px rgba(244, 88, 115, 0.5);
}

.jdb-pick-btn {
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  background: #222530;
  border: 1px solid #323646;
  color: #e5e7eb;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;
}

.jdb-pick-btn:hover:not(:disabled) {
  background: #2b2f3d;
  border-color: #444a5e;
  color: #fff;
}

.jdb-pick-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.jdb-btn-icon {
  width: 14px;
  height: 14px;
}

.jdb-tip {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.4;
  color: #8b909d;
}
</style>
