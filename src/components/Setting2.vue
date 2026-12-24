<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import MsgBox from './MsgBox.vue';
import {
  checkActorAndDownloadImage,
  getMPV,
  getSelectFolders,
  getTmpSelectFile,
  selectFolder,
} from '../utils/index.js';
import bus, { DATABASE_CLEARED, SCAN_FINISHED } from '../utils/eventBus.js';

const props = defineProps({
  modelValue: Boolean,
});

const emit = defineEmits(['update:modelValue', 'close-click']);

const visible = computed(() => props.modelValue);

const javFolders = ref([]);
const msgboxVisible = ref(false);
const noticeboxVisible = ref(false);
const noticeMsg = ref('');

const nfoCount = ref(0);
const scanVisible = ref(false);
const scanStep = ref(1);
const dbCount = ref(0);
const scanMsgs = ref([]);
const scanError = ref('');
const closeBtnVisible = ref(false);
const isCancelling = ref(false);
const ltxFile = ref('');

function closeSetting() {
  emit('update:modelValue', false);
  emit('close-click');
}

function onKeydown(e) {
  if (!visible.value || e.key !== 'Escape') return;
  if (
    scanVisible.value ||
    isUpdating.value ||
    cacheVisible.value ||
    msgboxVisible.value ||
    noticeboxVisible.value
  ) {
    return;
  }
  closeSetting();
}

async function onSelectFolder(index) {
  const filePath = await selectFolder(index);
  if (filePath) {
    javFolders.value[index] = { path: filePath };
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown);
  const arr = await getSelectFolders();
  if (arr && arr.length) {
    javFolders.value[0] = arr[0];
  }

  const config = await getMPV().getInitParams();
  ltxFile.value = config?.ltxPage01File || '';
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  stopScanTimer();
  stopCachePoll();
});

function getPath(index) {
  if (javFolders.value[index]) {
    return javFolders.value[index].path;
  }
  return '';
}

function clearDatabase() {
  msgboxVisible.value = true;
}

function closeMsgBox() {
  noticeboxVisible.value = false;
}

async function handleMsgBoxClick(type) {
  msgboxVisible.value = false;
  if (type === 1) {
    try {
      const result = await fetch(window.get_api_url('api/clear_database'));
      if (result.ok) {
        showNotice('数据库已清空！');
        await getMPV().clearFavorite();
        bus.emit(DATABASE_CLEARED);
      } else {
        const r = await result.json();
        if (r.error?.includes('no such table')) {
          showNotice('您还没有数据，请先扫描文件夹！');
        } else {
          showNotice('清空失败！');
        }
      }
    } catch {
      showNotice('清空失败，请检查后端服务！');
    }
  }
}

function showNotice(msg) {
  noticeMsg.value = msg;
  noticeboxVisible.value = true;
}

// ================= 扫描文件夹与取消扫描 =================
async function onScanFolder() {
  isCancelling.value = false;
  scanMsgs.value = [];
  scanError.value = '';
  nfoCount.value = 0;
  closeBtnVisible.value = false;

  try {
    const result = await fetch(window.get_api_url('api/scan_folder'));
    const r = await result.json();
    if (result.ok) {
      if (!r.success) {
        showNotice(r.error);
        return;
      }
      scanVisible.value = true;
      startScanTimer();
    } else {
      showNotice(r.error);
    }
  } catch {
    showNotice('扫描请求失败，请检查服务是否正常');
  }
}

async function cancelScan() {
  if (isCancelling.value) return;
  isCancelling.value = true;
  try {
    await fetch(window.get_api_url('api/cancel_scan'), { method: 'POST' });
    stopScanTimer();
    scanError.value = '扫描已手动取消';
    closeBtnVisible.value = true;
  } catch (err) {
    scanError.value = '取消请求失败：' + err.message;
    closeBtnVisible.value = true;
  } finally {
    isCancelling.value = false;
  }
}

let scanTimer = null;
function startScanTimer() {
  stopScanTimer();
  scanTimer = setInterval(() => {
    getScanStatus();
  }, 100);
}

function stopScanTimer() {
  if (scanTimer) {
    clearInterval(scanTimer);
    scanTimer = null;
  }
}

async function getScanStatus() {
  try {
    const result = await fetch(window.get_api_url('api/get_scan_status'));
    const r = await result.json();
    if (r.success) {
      scanStep.value = r.step;
      nfoCount.value = r.scanCount;
      dbCount.value = r.dbCount;

      if (r.msg && scanMsgs.value.indexOf(r.msg) === -1) {
        scanMsgs.value.push(r.msg);
      }

      if (r.scanFinish && !r.scanError) {
        if (!r.msg) {
          scanMsgs.value.push('扫描成功！您现在可以关闭界面。');
        }
        stopScanTimer();
        closeBtnVisible.value = true;
        bus.emit(SCAN_FINISHED);
        checkActorAndDownloadImage();
      } else if (r.scanFinish && r.scanError) {
        scanError.value = '扫描失败，失败原因：' + r.scanError;
        stopScanTimer();
        closeBtnVisible.value = true;
        bus.emit(SCAN_FINISHED);
      }
    }
  } catch {}
}

function handleCloseClick() {
  scanVisible.value = false;
}

const tabIndex = ref(0);
function tabClick(index) {
  tabIndex.value = index;
}

// ================= LTX 导入 =================
const isUpdating = ref(false);
const ltxMsg = ref('');
const showCloseLTXBtn = ref(false);

async function updateLTX() {
  if (isUpdating.value) return;

  showCloseLTXBtn.value = false;
  ltxMsg.value = '正在插入数据，请稍候...';
  isUpdating.value = true;

  try {
    const result = await fetch(window.get_api_url('api/update_ltx'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filePath: ltxFile.value,
      }),
    });

    const r = await result.json();
    if (r.success) {
      ltxMsg.value = `${r.insert} 条插入成功，${r.skipped} 条数据已存在`;
      bus.emit(SCAN_FINISHED);
    } else {
      ltxMsg.value = '插入失败，' + (r.error || '未知错误');
      bus.emit(SCAN_FINISHED);
    }
  } catch (err) {
    ltxMsg.value = '插入失败，请求异常：' + (err?.message || '网络错误');
  } finally {
    showCloseLTXBtn.value = true;
  }
}

async function onSelectLTXFolder(index) {
  const filePath = await getTmpSelectFile(index);
  if (filePath) {
    ltxFile.value = filePath;
  }
}

function closeLTX() {
  isUpdating.value = false;
}

// ================= 图片本地缓存进度控制 =================
const cacheVisible = ref(false);
const isStoppingCache = ref(false);
const cacheState = ref({
  isRunning: false,
  total: 0,
  current: 0,
  successCount: 0,
  failCount: 0,
  error: null,
});

const cachePercent = computed(() => {
  const { total, current } = cacheState.value;
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.round((current / total) * 100));
});

let cachePollTimer = null;

function startCachePoll() {
  stopCachePoll();
  cachePollTimer = setInterval(fetchCacheStatus, 800);
}

function stopCachePoll() {
  if (cachePollTimer) {
    clearInterval(cachePollTimer);
    cachePollTimer = null;
  }
}

async function fetchCacheStatus() {
  try {
    const res = await fetch(window.get_api_url('api/cache_images/status'));
    const data = await res.json();
    if (data.success) {
      cacheState.value = {
        isRunning: Boolean(data.isRunning),
        total: data.total || 0,
        current: data.current || 0,
        successCount: data.successCount || 0,
        failCount: data.failCount || 0,
        error: data.error || null,
      };
      if (!data.isRunning) {
        stopCachePoll();
      }
    }
  } catch {}
}

async function cacheLTX() {
  if (cacheState.value.isRunning) {
    cacheVisible.value = true;
    startCachePoll();
    return;
  }

  try {
    const res = await fetch(window.get_api_url('api/cache_images/start'));
    const r = await res.json();
    if (!r.success) {
      showNotice(r.message || '启动缓存失败');
      return;
    }

    cacheVisible.value = true;
    await fetchCacheStatus();
    startCachePoll();
  } catch (err) {
    showNotice('启动缓存请求失败：' + err.message);
  }
}

async function stopCacheTask() {
  if (isStoppingCache.value) return;
  isStoppingCache.value = true;
  try {
    await fetch(window.get_api_url('api/cache_images/stop'), { method: 'POST' });
    stopCachePoll();
    await fetchCacheStatus();
  } catch (err) {
    showNotice('停止缓存失败：' + err.message);
  } finally {
    isStoppingCache.value = false;
  }
}

function hideCacheModal() {
  cacheVisible.value = false;
}

watch(visible, async (isOpen) => {
  if (isOpen) {
    await fetchCacheStatus();
    if (cacheState.value.isRunning) {
      startCachePoll();
    }
  } else {
    stopCachePoll();
  }
});
</script>

<template>
  <!-- 1. 主设置弹窗 -->
  <Transition name="st-fade">
    <div v-if="visible" class="st-backdrop" @click.self="closeSetting">
      <div class="st-window" role="dialog" aria-modal="true" aria-label="设置">
        <div class="st-header">
          <div class="st-header-left">
            <svg class="st-gear-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <h2 class="st-title">设置</h2>

            <div class="st-tabs">
              <button
                type="button"
                class="st-tab-btn"
                :class="{ active: tabIndex === 0 }"
                @click="tabClick(0)"
              >
                LTX
              </button>
              <button
                type="button"
                class="st-tab-btn"
                :class="{ active: tabIndex === 1 }"
                @click="tabClick(1)"
              >
                刮削
              </button>
            </div>
          </div>

          <button type="button" class="st-close-btn" title="关闭 (Esc)" @click="closeSetting">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="st-body">
          <!-- Tab 0: LTX -->
          <div v-show="tabIndex === 0" class="st-panel">
            <div class="st-field">
              <label class="st-label">LTX 数据文件</label>
              <div class="st-path-row">
                <input
                  type="text"
                  class="st-input"
                  :value="ltxFile"
                  placeholder="请选择 JSON 数据文件路径..."
                  readonly
                />
                <button type="button" class="st-pick-btn" @click.prevent="onSelectLTXFolder(0)">
                  <svg class="st-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span>选择文件</span>
                </button>
              </div>
            </div>

            <div class="st-notice">
              <div class="st-notice-title">
                <svg class="st-info-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>使用说明</span>
              </div>
              <p>
                LTX 数据格式文件位于 <code>server/config/ltx_data/page001.json</code>。如需添加新数据，请参考该文件格式新建数据文件，选择后点击“更新 LTX”即可导入。
              </p>
              <p>
                “缓存数据”会将封面与预览图缓存至本地；若中途关闭应用，下次打开会自动断点续传，已缓存的图片不会重复下载。
              </p>
            </div>

            <div class="st-actions">
              <button type="button" class="st-btn st-btn-primary" @click="updateLTX">
                更新 LTX
              </button>
              <button type="button" class="st-btn st-btn-secondary" @click="cacheLTX">
                {{ cacheState.isRunning ? `缓存中 ${cachePercent}%` : '缓存数据' }}
              </button>
            </div>
          </div>

          <!-- Tab 1: 刮削 -->
          <div v-show="tabIndex === 1" class="st-panel">
            <div class="st-field">
              <label class="st-label">NFO 文件夹</label>
              <div class="st-path-row">
                <input
                  type="text"
                  class="st-input"
                  :value="getPath(0)"
                  placeholder="请选择刮削输出根目录 (XXX_output)..."
                  readonly
                />
                <button type="button" class="st-pick-btn" @click.prevent="onSelectFolder(0)">
                  <svg class="st-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
                  </svg>
                  <span>选择目录</span>
                </button>
              </div>
            </div>

            <div class="st-notice">
              <div class="st-notice-title">
                <svg class="st-info-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>目录说明</span>
              </div>
              <p>
                目录为刮削根目录，一般的刮削器输出目录为 <code>XXX_output</code>，请选择该目录即可。本程序使用 MDCx 刮削测试，其它刮削器暂未测试。
              </p>
            </div>

            <div class="st-actions">
              <button type="button" class="st-btn st-btn-primary" @click="onScanFolder">
                扫描文件夹
              </button>
              <button type="button" class="st-btn st-btn-danger" @click="clearDatabase">
                清空数据库
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>

  <!-- 2. 扫描文件夹进度弹窗（带取消扫描按钮） -->
  <Transition name="st-fade">
    <div v-if="scanVisible" class="progress-backdrop">
      <div class="progress-card">
        <div class="progress-header">
          <div class="progress-title-wrap">
            <span v-if="!closeBtnVisible" class="progress-spinner"></span>
            <span v-else-if="scanError" class="progress-status-dot is-err">✕</span>
            <span v-else class="progress-status-dot is-ok">✓</span>
            <h3>{{ closeBtnVisible ? (scanError ? '扫描已停止' : '扫描完成') : '正在扫描文件夹...' }}</h3>
          </div>

          <button
            v-if="closeBtnVisible"
            type="button"
            class="st-close-btn"
            @click="handleCloseClick"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="progress-log-box">
          <div class="progress-count">
            {{ nfoCount > 0 ? `正在处理 NFO 文件：${nfoCount}` : '扫描中...' }}
          </div>
          <div v-for="(msg, i) in scanMsgs" :key="i" class="progress-msg-ok">
            {{ msg }}
          </div>
          <div v-if="scanError" class="progress-msg-err">{{ scanError }}</div>
        </div>

        <div class="progress-warn">
          生成数据可能需要数分钟，请耐心等待扫描完成，期间请勿关闭应用！
        </div>

        <div class="progress-footer">
          <button
            v-if="!closeBtnVisible"
            type="button"
            class="st-btn st-btn-danger"
            :disabled="isCancelling"
            @click="cancelScan"
          >
            {{ isCancelling ? '正在取消...' : '取消扫描' }}
          </button>

          <button
            v-else
            type="button"
            class="st-btn st-btn-secondary"
            @click="handleCloseClick"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- 3. LTX 插入数据进度弹窗 -->
  <Transition name="st-fade">
    <div v-if="isUpdating" class="progress-backdrop">
      <div class="progress-card">
        <div class="progress-header">
          <div class="progress-title-wrap">
            <span v-if="!showCloseLTXBtn" class="progress-spinner"></span>
            <span v-else class="progress-status-dot is-ok">✓</span>
            <h3>LTX 数据导入</h3>
          </div>
        </div>

        <div class="progress-log-box">
          <div class="progress-msg-ok">{{ ltxMsg }}</div>
        </div>

        <div v-if="showCloseLTXBtn" class="progress-footer">
          <button type="button" class="st-btn st-btn-secondary" @click="closeLTX">
            关闭
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- 4. 图片本地缓存进度弹窗 -->
  <Transition name="st-fade">
    <div v-if="cacheVisible" class="progress-backdrop">
      <div class="progress-card">
        <div class="progress-header">
          <div class="progress-title-wrap">
            <span v-if="cacheState.isRunning" class="progress-spinner"></span>
            <span v-else-if="cacheState.error" class="progress-status-dot is-err">✕</span>
            <span v-else class="progress-status-dot is-ok">✓</span>
            <h3>
              {{
                cacheState.isRunning
                  ? '正在缓存图片到本地...'
                  : cacheState.error
                  ? '缓存出错'
                  : '图片缓存已完成'
              }}
            </h3>
          </div>

          <button type="button" class="st-close-btn" title="隐藏到后台" @click="hideCacheModal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="progress-log-box">
          <template v-if="cacheState.total > 0">
            <div class="cache-progress-top">
              <span>进度：{{ cacheState.current }} / {{ cacheState.total }}</span>
              <span class="cache-percent">{{ cachePercent }}%</span>
            </div>
            <div class="cache-bar-track">
              <div class="cache-bar-fill" :style="{ width: `${cachePercent}%` }"></div>
            </div>
            <div class="cache-stats-row">
              <span class="progress-msg-ok">成功：{{ cacheState.successCount }} 张</span>
              <span class="cache-fail-text">失败：{{ cacheState.failCount }} 张</span>
            </div>
          </template>

          <div v-else class="progress-msg-ok">
            {{ cacheState.isRunning ? '正在统计需要缓存的网络图片...' : '所有图片均已缓存在本地，无需重复下载！' }}
          </div>

          <div v-if="cacheState.error" class="progress-msg-err">{{ cacheState.error }}</div>
        </div>

        <div v-if="cacheState.isRunning" class="progress-warn">
          关闭此窗口或退出应用后，下次打开仍会自动接着下载；点击“停止缓存”才会彻底取消。
        </div>

        <div class="progress-footer cache-footer">
          <template v-if="cacheState.isRunning">
            <button
              type="button"
              class="st-btn st-btn-danger"
              :disabled="isStoppingCache"
              @click="stopCacheTask"
            >
              {{ isStoppingCache ? '正在停止...' : '停止缓存' }}
            </button>
            <button type="button" class="st-btn st-btn-secondary" @click="hideCacheModal">
              后台下载
            </button>
          </template>

          <button v-else type="button" class="st-btn st-btn-secondary" @click="hideCacheModal">
            关闭
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- 5. 确认与提示框 -->
  <MsgBox
    :visible="msgboxVisible"
    :options="{ title: '提示', msg: '你确定要清空数据库吗？', onClick: handleMsgBoxClick }"
  />
  <MsgBox
    :visible="noticeboxVisible"
    :options="{ title: '提示', msg: noticeMsg, type: 2, onClick: closeMsgBox }"
  />
</template>

<style scoped>
.st-backdrop {
  position: fixed;
  top: 30px;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1500;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.st-window {
  width: min(92vw, 680px);
  background: #14161c;
  border: 1px solid #282b36;
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
  overflow: hidden;
  color: #e5e7eb;
}

.st-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  background: #181a22;
  border-bottom: 1px solid #252834;
}

.st-header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.st-gear-icon {
  width: 17px;
  height: 17px;
  color: #f45873;
}

.st-title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 600;
  color: #f3f4f6;
}

.st-tabs {
  margin-left: 8px;
  padding: 3px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: #101217;
  border: 1px solid #262934;
  border-radius: 9999px;
}

.st-tab-btn {
  height: 26px;
  padding: 0 14px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: #8b909d;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.st-tab-btn:hover {
  color: #e5e7eb;
}

.st-tab-btn.active {
  background: rgba(244, 88, 115, 0.16);
  color: #f45873;
}

.st-close-btn {
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid #2d313f;
  border-radius: 8px;
  background: #20232d;
  color: #9ca3af;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.st-close-btn svg {
  width: 15px;
  height: 15px;
}

.st-close-btn:hover {
  background: rgba(244, 88, 115, 0.16);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
}

.st-body {
  padding: 20px 22px 24px;
}

.st-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.st-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.st-label {
  font-size: 13px;
  font-weight: 500;
  color: #cbd5e1;
}

.st-path-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.st-input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border-radius: 9px;
  background: #0e0f12;
  border: 1px solid #282b36;
  color: #e5e7eb;
  font-size: 12.5px;
  outline: none;
  box-sizing: border-box;
}

.st-input::placeholder {
  color: #5b606e;
}

.st-pick-btn {
  height: 38px;
  padding: 0 14px;
  border-radius: 9px;
  background: #222530;
  border: 1px solid #323646;
  color: #e5e7eb;
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;
}

.st-pick-btn:hover {
  background: #2b2f3d;
  border-color: #444a5e;
  color: #fff;
}

.st-btn-icon {
  width: 14px;
  height: 14px;
}

.st-notice {
  padding: 12px 14px;
  border-radius: 10px;
  background: #181a22;
  border: 1px solid #252834;
  border-left: 3px solid #60a5fa;
  font-size: 12.5px;
  line-height: 1.65;
  color: #8b909d;
}

.st-notice-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  color: #cbd5e1;
  font-weight: 600;
}

.st-info-icon {
  width: 14px;
  height: 14px;
  color: #60a5fa;
}

.st-notice p {
  margin: 0;
}
.st-notice p + p {
  margin-top: 6px;
}

.st-notice code {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.07);
  color: #e5e7eb;
  font-family: monospace;
  font-size: 12px;
}

.st-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 4px;
}

.st-btn {
  height: 36px;
  padding: 0 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.st-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.st-btn-primary {
  background: rgba(59, 130, 246, 0.14);
  border: 1px solid rgba(59, 130, 246, 0.55);
  color: #60a5fa;
}
.st-btn-primary:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.25);
  border-color: rgba(59, 130, 246, 0.85);
  color: #93c5fd;
}

.st-btn-secondary {
  background: #222530;
  border: 1px solid #323646;
  color: #e5e7eb;
}
.st-btn-secondary:hover:not(:disabled) {
  background: #2c303f;
  color: #fff;
}

.st-btn-danger {
  background: rgba(244, 88, 115, 0.1);
  border: 1px solid rgba(244, 88, 115, 0.45);
  color: #f45873;
}
.st-btn-danger:hover:not(:disabled) {
  background: rgba(244, 88, 115, 0.22);
  border-color: rgba(244, 88, 115, 0.85);
}

/* 进度弹窗 */
.progress-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2200;
  background: rgba(0, 0, 0, 0.78);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.progress-card {
  width: min(90vw, 460px);
  padding: 20px;
  background: #16181f;
  border: 1px solid #2b2e3a;
  border-radius: 14px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.75);
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: #e5e7eb;
}

.progress-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.progress-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.progress-title-wrap h3 {
  margin: 0;
  font-size: 15.5px;
  font-weight: 600;
  color: #f3f4f6;
}

.progress-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(96, 165, 250, 0.25);
  border-top-color: #60a5fa;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.progress-status-dot {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
}
.progress-status-dot.is-ok {
  background: rgba(16, 185, 129, 0.18);
  color: #34d399;
}
.progress-status-dot.is-err {
  background: rgba(244, 88, 115, 0.18);
  color: #f45873;
}

.progress-log-box {
  padding: 12px 14px;
  border-radius: 10px;
  background: #101217;
  border: 1px solid #222530;
  max-height: 200px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.6;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.progress-count {
  color: #cbd5e1;
  font-weight: 500;
}

.progress-msg-ok {
  color: #34d399;
}

.progress-msg-err {
  color: #f45873;
}

.progress-warn {
  padding: 9px 12px;
  border-radius: 8px;
  background: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.25);
  color: #fbbf24;
  font-size: 12px;
  line-height: 1.5;
}

.progress-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

/* 缓存进度条样式 */
.cache-progress-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: #cbd5e1;
  margin-bottom: 6px;
}

.cache-percent {
  font-weight: 700;
  color: #60a5fa;
  font-variant-numeric: tabular-nums;
}

.cache-bar-track {
  width: 100%;
  height: 8px;
  border-radius: 9999px;
  background: #1d202b;
  overflow: hidden;
  margin-bottom: 8px;
}

.cache-bar-fill {
  height: 100%;
  border-radius: 9999px;
  background: linear-gradient(90deg, #3b82f6, #60a5fa);
  transition: width 0.25s ease;
}

.cache-stats-row {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 12.5px;
}

.cache-fail-text {
  color: #f45873;
}

.st-fade-enter-active,
.st-fade-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.st-fade-enter-from,
.st-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>