<script setup lang="ts">
// 文章详情页：正文渲染（Prism 高亮 + 复制按钮）、元信息栏、悬浮 TOC、阅读进度、
// 上一篇/下一篇导航与 giscus 评论面板。正文按 id 从 articlesIndex 懒加载。
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Prism from 'prismjs';
import 'prismjs/themes/prism.css';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-typescript';

import Window from '../components/Window.vue';
import ReadComments from '../components/ReadComments.vue';
import { notes } from '../data/notes';
import { loadArticle } from '../data/articlesIndex';
import { categoryNames } from '../data/categories';
import { closeWindows } from '../winNav';

const route = useRoute();
const router = useRouter();

const noteId = computed(() => route.params.id as string);
const note = computed(() => notes.find(n => n.id === noteId.value));

const noteContent = ref('');
const isLoading = ref(true);
const rootEl = ref<HTMLElement | null>(null);

const windowTitle = computed(() => note.value ? note.value.title : '文章未找到');

const currentIndex = computed(() => notes.findIndex(n => n.id === noteId.value));
const prevNote = computed(() => (currentIndex.value > 0 ? notes[currentIndex.value - 1] : null));
const nextNote = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < notes.length - 1 ? notes[currentIndex.value + 1] : null
);

const charCount = computed(() => noteContent.value.replace(/<[^>]*>/g, '').replace(/\s/g, '').length);
const readMinutes = computed(() => Math.max(1, Math.round(charCount.value / 400)));

// ============ 阅读体验：复制按钮 / 目录 / 进度条 ============
interface TocItem { id: string; text: string; level: number }
const headings = ref<TocItem[]>([]);
const activeHeading = ref('');
const progress = ref(0);
const scrollable = ref(false);   // 内容是否可滚动（决定"回到顶部"按钮是否出现）
// 目录默认收起：展开态会遮挡文章（尤其窗口最大化时），用户点标签自行展开；
// 切换文章时保持当前收起/展开选择，不做重置
const tocCollapsed = ref(true);
// 窗口最小化时把 Teleport 到 body 的悬浮目录/进度条一起藏起来，任务栏恢复时再显示
const overlayOn = ref(true);
let scrollerEl: HTMLElement | null = null;

function copyText(text: string): Promise<void> {
  // 首选异步 Clipboard API；http 环境（非安全上下文）下它不存在，
  // 退回老式 execCommand 方案：造一个隐形 textarea 选中再复制
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy') ? resolve() : reject(new Error('copy failed'));
    } catch (err) {
      reject(err as Error);
    } finally {
      ta.remove();
    }
  });
}

// 给每个代码块包一层并挂 Win98 风格"复制"按钮（v-html 重渲染后需重新装饰）
function decorateCode(): void {
  rootEl.value?.querySelectorAll('pre').forEach(pre => {
    const parent = pre.parentNode as HTMLElement | null;
    if (!parent || parent.classList.contains('code-wrap')) return;
    const wrap = document.createElement('div');
    wrap.className = 'code-wrap';
    parent.insertBefore(wrap, pre);
    wrap.appendChild(pre);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'code-copy';
    btn.textContent = '复制';
    btn.addEventListener('click', () => {
      const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
      copyText(code).then(() => {
        btn.textContent = '已复制 ✓';
        btn.classList.add('ok');
        setTimeout(() => { btn.textContent = '复制'; btn.classList.remove('ok'); }, 1600);
      }).catch(() => { btn.textContent = '复制失败'; });
    });
    wrap.appendChild(btn);
  });
}

// 从渲染后的 HTML 抽取 h2/h3 生成目录
function extractToc(): void {
  const article = rootEl.value?.querySelector('.note-article');
  const hs = article ? Array.from(article.querySelectorAll('h2, h3')) : [];
  headings.value = hs.map((h, i) => {
    if (!h.id) h.id = `sec-${noteId.value}-${i}`;
    return { id: h.id, text: (h.textContent ?? '').trim(), level: h.tagName === 'H3' ? 3 : 2 };
  }).filter(h => h.text.length > 0);
  // 默认收起（用户可自行展开）；切换文章时保留用户当前的收起/展开选择
}

function tocClick(h: TocItem): void {
  const el = document.getElementById(h.id);
  if (!el || !scrollerEl) return;
  // 换算"标题在滚动内容里的绝对位置"：
  //   标题相对视口的位置 - 滚动容器相对视口的位置 = 标题在容器内的可见偏移
  //   再加上已滚过的距离 scrollTop = 标题在整篇内容里的位置（-10 留一点呼吸空隙）
  const scRect = scrollerEl.getBoundingClientRect();
  const top = el.getBoundingClientRect().top - scRect.top + scrollerEl.scrollTop - 10;
  scrollerEl.scrollTo({ top, behavior: 'smooth' });
}

// 滚动容器（.win-content）：阅读进度 + 当前章节高亮
function updateScrollState(): void {
  const sc = scrollerEl;
  if (!sc) return;
  const max = sc.scrollHeight - sc.clientHeight;
  scrollable.value = max > 4;
  progress.value = max > 4 ? Math.min(1, Math.max(0, sc.scrollTop / max)) : 1;
  // 当前章节高亮：目录按文档顺序排列，逐个看标题是否已滚过容器顶部下方 96px 的"基准线"，
  // 最后一个越过基准线的就是当前章节；遇到第一个还没到的就停（后面的必然更远）
  const scRect = sc.getBoundingClientRect();
  let cur = '';
  for (const h of headings.value) {
    const el = document.getElementById(h.id);
    if (!el) continue;
    if (el.getBoundingClientRect().top - scRect.top < 96) cur = h.id;
    else break;
  }
  activeHeading.value = cur;
}

function attachScroller(): void {
  detachScroller();
  scrollerEl = (rootEl.value?.closest('.win-content') as HTMLElement | null) ?? null;
  scrollerEl?.addEventListener('scroll', updateScrollState, { passive: true });
  updateScrollState();
}

function detachScroller(): void {
  scrollerEl?.removeEventListener('scroll', updateScrollState);
  scrollerEl = null;
}

const scrollToTop = () => {
  scrollerEl?.scrollTo({ top: 0 });
};

// 连点上一篇/下一篇时旧的异步加载结果按序号丢弃
let loadSeq = 0;

const loadNote = async () => {
  const current = note.value;
  if (!current) {
    noteContent.value = '';
    isLoading.value = false;
    return;
  }
  const mySeq = ++loadSeq;
  isLoading.value = true;
  const html = await loadArticle(current.id);
  if (mySeq !== loadSeq) return; // 快速连点上一篇/下一篇时丢弃过期结果
  noteContent.value = html;
  isLoading.value = false;
  await nextTick();
  if (rootEl.value) {
    Prism.highlightAllUnder(rootEl.value);
    decorateCode();
    extractToc();
  }
  attachScroller();
  scrollToTop();
};

watch(noteId, loadNote, { immediate: true });
onMounted(attachScroller);
onUnmounted(detachScroller);

const goNote = (id?: string) => {
  // 上一篇/下一篇用 replace：历史里不留中间文章，关窗回退不会弹回上一篇（乒乓环）
  if (id) router.replace(`/notes/${id}`);
};
</script>

<template>
  <Window
    :title="windowTitle"
    icon="fa fa-file-text-o"
    isOpen
    isActive
    @close="closeWindows(['note'])"
    @minimize="overlayOn = false"
    @restore="overlayOn = true"
  >
    <div ref="rootEl">
      <!-- 文章未找到 -->
      <div v-if="!note" class="text-center py-12 px-4 text-sm">
        <p class="text-4xl mb-4">📄</p>
        <h2 class="text-base font-bold text-[#000080] mb-2">文章不存在</h2>
        <p class="text-gray-600 mb-1">没有找到文章「{{ noteId }}」，链接可能已失效。</p>
        <router-link to="/all-notes" replace class="inline-block mt-3 font-bold text-[#000080] hover:bg-[#000080] hover:text-white px-1">← 返回我的文章</router-link>
      </div>

      <template v-else>
        <!-- 文章信息头 -->
        <header class="bg-[#f0f0f0] shadow-win95-inset p-3 mb-4 flex items-start gap-3">
          <div class="w-10 h-10 bg-white shadow-win95-inset flex items-center justify-center shrink-0">
            <i :class="note.icon" class="text-xl text-[#000080]"></i>
          </div>
          <div class="min-w-0">
            <h2 class="text-base font-bold text-[#000080] leading-snug break-words">{{ note.title }}</h2>
            <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-600 mt-1">
              <span title="发布日期"><i class="fa fa-calendar-o mr-1"></i>{{ note.date }}</span>
              <span v-if="note.category" title="分类"><i class="fa fa-folder-open-o mr-1"></i>{{ categoryNames[note.category] }}</span>
              <span title="不含代码的正文长度" v-if="!isLoading"><i class="fa fa-file-text-o mr-1"></i>约 {{ charCount }} 字 · 预计 {{ readMinutes }} 分钟读完</span>
            </div>
          </div>
        </header>

        <!-- 正文 -->
        <div v-if="isLoading" class="text-gray-500 text-sm py-10 text-center">
          <i class="fa fa-hourglass-half mr-1"></i>正在打开文档...
        </div>
        <article v-else class="note-article" v-html="noteContent"></article>

        <!-- 上一篇 / 下一篇 -->
        <footer v-if="!isLoading" class="mt-10 pt-3 border-t-2 border-t-[#808080]">
          <div class="flex flex-col sm:flex-row gap-2">
            <button
              :disabled="!prevNote"
              @click="goNote(prevNote?.id)"
              class="flex-1 min-w-0 text-left px-3 py-1.5 bg-[#c0c0c0] text-xs text-black shadow-win95-outset active:shadow-win95-inset win-btn cursor-pointer disabled:opacity-50 disabled:cursor-default"
              :title="prevNote ? prevNote.title : '已经是第一篇'"
            >
              <span class="text-[11px] text-gray-700 block">← 上一篇</span>
              <span class="block truncate font-bold">{{ prevNote ? prevNote.title : '没有更多文章' }}</span>
            </button>
            <button
              :disabled="!nextNote"
              @click="goNote(nextNote?.id)"
              class="flex-1 min-w-0 text-right px-3 py-1.5 bg-[#c0c0c0] text-xs text-black shadow-win95-outset active:shadow-win95-inset win-btn cursor-pointer disabled:opacity-50 disabled:cursor-default"
              :title="nextNote ? nextNote.title : '已经是最后一篇'"
            >
              <span class="text-[11px] text-gray-700 block">下一篇 →</span>
              <span class="block truncate font-bold">{{ nextNote ? nextNote.title : '没有更多文章' }}</span>
            </button>
          </div>
          <div class="mt-3 text-center">
            <button
              @click="router.replace('/all-notes')"
              class="px-4 py-1 bg-[#c0c0c0] text-xs text-black shadow-win95-outset active:shadow-win95-inset win-btn cursor-pointer"
            >
              <i class="fa fa-arrow-up mr-1"></i>返回我的文章
            </button>
          </div>
        </footer>
      </template>
    </div>
  </Window>

  <!-- 阅读进度条 + 悬浮目录：Teleport 到 body（Window 自带 translate transform 会劫持 fixed 定位）。
       注意：Teleport 使本组件变为多根组件，App.vue 路由层的 pointer-events-auto 不再透传——
       该类已在 Window.vue 根元素上内置，勿移除，否则整个文章窗口会点击穿透。 -->
  <Teleport to="body">
    <div v-if="overlayOn && note && !isLoading" class="read-progress" aria-hidden="true">
      <div class="read-progress-fill" :style="{ width: (progress * 100).toFixed(1) + '%' }"></div>
    </div>
    <div
      v-if="overlayOn && note && !isLoading && headings.length >= 3"
      class="read-toc"
      :class="{ collapsed: tocCollapsed }"
    >
      <button type="button" class="read-toc-head" @click="tocCollapsed = !tocCollapsed">
        <i class="fa fa-list-ul"></i>
        <span>目录</span>
        <span class="read-toc-count">{{ headings.length }}</span>
        <i class="fa fa-caret-square-o-right toggle"></i>
      </button>
      <ul v-show="!tocCollapsed">
        <li
          v-for="h in headings"
          :key="h.id"
          :class="[h.level === 3 ? 'sub' : '', { active: activeHeading === h.id }]"
        >
          <button type="button" @click="tocClick(h)">{{ h.text }}</button>
        </li>
      </ul>
    </div>
    <!-- 评论面板：Giscus（GitHub Discussions），右侧浮动、可展开滚动 -->
    <ReadComments v-if="overlayOn && note && !isLoading" :article-id="note?.id ?? ''" />

    <!-- 回到顶部：滚过开头才出现；短文/未滚动不出现 -->
    <Transition name="bt-fade">
      <button
        v-if="overlayOn && note && !isLoading && scrollable && progress > 0.12"
        type="button"
        class="back-top"
        title="回到顶部"
        @click="scrollToTop"
      >
        <i class="fa fa-arrow-up"></i>
      </button>
    </Transition>
  </Teleport>
</template>

<style>
.note-article {
  font-family: 'MS Sans Serif', 'Tahoma', 'Microsoft YaHei', sans-serif;
  font-size: 13px;
  line-height: 1.75;
  color: #1a1a1a;
  word-break: break-word;
}
.note-article h1 {
  font-size: 1.45em;
  font-weight: bold;
  color: #000080;
  line-height: 1.4;
  margin: 4px 0 14px;
  padding: 0 0 8px;
  border-bottom: 2px solid #000080;
}
.note-article h2 {
  font-size: 1.2em;
  font-weight: bold;
  color: #000080;
  margin: 1.8em 0 0.7em;
  padding: 3px 8px;
  border-left: 4px solid #000080;
  background: #e8ecf3;
}
.note-article h3 {
  font-size: 1.08em;
  font-weight: bold;
  color: #333;
  margin: 1.4em 0 0.5em;
}
.note-article p { margin: 0 0 1em; }
.note-article ul { margin: 0 0 1em; padding-left: 1.8em; list-style-type: disc; }
.note-article ol { margin: 0 0 1em; padding-left: 1.8em; list-style-type: decimal; }
.note-article li { margin-bottom: 0.45em; }
.note-article a {
  color: #000080;
  text-decoration: underline;
}
.note-article a:hover {
  background: #000080;
  color: #ffffff;
  text-decoration: none;
}
.note-article code {
  font-family: 'Courier New', Consolas, monospace;
  font-size: 0.92em;
  background: #ffffff;
  border: 1px solid;
  border-color: #808080 #dfdfdf #dfdfdf #808080;
  padding: 0 4px;
}
.note-article pre {
  overflow-x: auto;
}
.note-article pre code {
  background: transparent;
  border: none;
  padding: 0;
  font-size: 13px;
}
.note-article table {
  width: 100%;
  border-collapse: collapse;
  margin: 0 0 1em;
  background: #ffffff;
  font-size: 12px;
}
.note-article th {
  background: #dfdfdf;
  border: 1px solid #808080;
  padding: 6px 8px;
  text-align: left;
  font-weight: bold;
  vertical-align: top;
}
.note-article td {
  border: 1px solid #a0a0a0;
  padding: 6px 8px;
  text-align: left;
  vertical-align: top;
}
.note-article tbody tr:nth-child(even) td {
  background: #f6f6f6;
}
.note-article blockquote {
  margin: 0 0 1em;
  padding: 8px 12px;
  background: #f4f4f4;
  border-left: 4px solid #808080;
}
.note-article hr {
  border: none;
  border-top: 1px solid #808080;
  border-bottom: 1px solid #ffffff;
  margin: 1.5em 0;
}

/* ============ 阅读体验：复制按钮 / 目录 / 进度条（Teleport 到 body，全局样式） ============ */
/* 顶部阅读进度条：Win98 分段蓝色块 */
.read-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 7px;
  background: #ffffff;
  border-bottom: 1px solid #808080;
  box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.25);
  z-index: 45;
  pointer-events: none;
}
.read-progress-fill {
  height: 100%;
  background: repeating-linear-gradient(90deg, #000080 0 9px, #c0c0c0 9px 11px);
  transition: width 0.12s linear;
}

/* 悬浮目录：右侧迷你 Win98 面板 */
.read-toc {
  position: fixed;
  top: 66px;
  right: 10px;
  width: 216px;
  max-height: 64vh;
  display: flex;
  flex-direction: column;
  background: #c0c0c0;
  border: 2px solid;
  border-color: #ffffff #0a0a0a #0a0a0a #ffffff;
  box-shadow: 3px 3px 8px rgba(0, 0, 0, 0.4);
  z-index: 45;
  font-family: 'MS Sans Serif', Tahoma, 'Microsoft YaHei', sans-serif;
}
.read-toc.collapsed { max-height: none; }
.read-toc-head {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  border: none;
  background: #c0c0c0;
  padding: 4px 7px;
  font-size: 11px;
  font-weight: bold;
  color: #000080;
  cursor: pointer;
  text-align: left;
  border-bottom: 1px solid #808080;
  box-shadow: inset 0 1px 0 #ffffff;
}
.read-toc.collapsed .read-toc-head { border-bottom-color: transparent; box-shadow: none; }
.read-toc-head .read-toc-count {
  margin-left: auto;
  font-weight: normal;
  color: #555;
  font-size: 10px;
}
.read-toc-head .toggle { color: #555; transition: transform 0.15s; }
.read-toc.collapsed .toggle { transform: rotate(180deg); }
.read-toc ul {
  list-style: none;
  margin: 3px;
  padding: 3px;
  overflow-y: auto;
  background: #fff;
  border: 1px solid;
  border-color: #808080 #dfdfdf #dfdfdf #808080;
}
.read-toc li button {
  display: block;
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  font-size: 11px;
  color: #1a1a1a;
  padding: 3px 6px;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.read-toc li.sub button { padding-left: 20px; color: #555; }
.read-toc li button:hover { background: #000080; color: #fff; }
.read-toc li.active button {
  background: #000080;
  color: #fff;
  font-weight: bold;
}
@media (max-width: 899px) {
  .read-toc { display: none; }
}

/* 代码块：相对容器 + 复制按钮（悬停浮现，触屏常显） */
.note-article .code-wrap,
.note-article pre.code-wrap {
  position: relative;
}
.note-article .code-wrap pre { margin: 0 0 1em; }
.code-copy {
  position: absolute;
  top: 5px;
  right: 5px;
  border: 1px solid;
  border-color: #ffffff #0a0a0a #0a0a0a #ffffff;
  box-shadow: inset -1px -1px #0a0a0a, inset 1px 1px #ffffff, inset -2px -2px #808080, inset 2px 2px #dfdfdf;
  background: #c0c0c0;
  color: #000;
  font: 10px 'MS Sans Serif', Tahoma, 'Microsoft YaHei', sans-serif;
  padding: 2px 7px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s;
  z-index: 2;
}
.code-wrap:hover .code-copy,
.code-copy:focus-visible { opacity: 1; }
.code-copy:active {
  border-color: #0a0a0a #ffffff #ffffff #0a0a0a;
  box-shadow: inset -1px -1px #ffffff, inset 1px 1px #0a0a0a;
}
.code-copy.ok { color: #008000; font-weight: bold; }
@media (hover: none) {
  .code-copy { opacity: 1; }
}

/* ============ 回到顶部：右下角 Win98 小方钮（评论面板收起态上方） ============ */
.back-top {
  position: fixed;
  right: 12px;
  bottom: 92px;
  z-index: 45;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #c0c0c0;
  color: #000;
  border: none;
  cursor: pointer;
  font-size: 13px;
  box-shadow: inset -1px -1px #0a0a0a, inset 1px 1px #ffffff, inset -2px -2px #808080, inset 2px 2px #dfdfdf;
}
.back-top:active {
  box-shadow: inset -1px -1px #ffffff, inset 1px 1px #0a0a0a;
}
.bt-fade-enter-active, .bt-fade-leave-active { transition: opacity 0.15s; }
.bt-fade-enter-from, .bt-fade-leave-to { opacity: 0; }
</style>
