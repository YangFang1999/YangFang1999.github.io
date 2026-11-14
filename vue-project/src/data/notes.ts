// 文章元数据总表：id/title/date/icon/path/category。
// id 是全站主键（giscus 评论按 notes/<id> 映射，永不更改）；数组必须保持时间序——
// 上一篇/下一篇翻页与终端 dir 排序都依赖它。
export interface Note {
  id: string;
  title: string;
  date: string;
  icon: string;
  path: string;
  category?: string;
  content?: string;
}

export const notes: Note[] = [
  { id: 'hello-world', title: 'Hello World', date: '2023-10-01', icon: 'fa fa-paper-plane', path: '/notes/hello-world', category: 'java' },
  { id: 'idea-shortcuts', title: 'IDEA Shortcuts', date: '2023-11-01', icon: 'fa fa-keyboard-o', path: '/notes/idea-shortcuts', category: 'java' },
  { id: 'java-collections-framework', title: 'Java Collections', date: '2023-11-15', icon: 'fa fa-sitemap', path: '/notes/java-collections-framework', category: 'java' },
  { id: 'vue-migration', title: 'Vue Migration', date: '2024-03-15', icon: 'fa fa-exchange', path: '/notes/vue-migration', category: 'frontend' },
  { id: 'spring-boot-guide', title: 'Spring Boot Guide', date: '2024-03-20', icon: 'fa fa-leaf', path: '/notes/spring-boot-guide', category: 'spring' },
  { id: 'mysql-basics', title: 'MySQL Basics', date: '2024-03-22', icon: 'fa fa-database', path: '/notes/mysql-basics', category: 'database' },
  { id: 'git-basics', title: 'Git 常用命令', date: '2024-04-05', icon: 'fa fa-code-fork', path: '/notes/git-basics', category: 'devops' },
  { id: 'docker-intro', title: 'Docker 入门指南', date: '2024-04-12', icon: 'fa fa-ship', path: '/notes/docker-intro', category: 'devops' },
  { id: 'linux-commands', title: 'Linux 基础命令', date: '2024-04-20', icon: 'fa fa-terminal', path: '/notes/linux-commands', category: 'devops' },
  { id: 'javascript-es6', title: 'JavaScript ES6+ 新特性', date: '2024-05-01', icon: 'fa fa-gears', path: '/notes/javascript-es6', category: 'frontend' },
  { id: 'design-patterns', title: '设计模式入门', date: '2024-05-15', icon: 'fa fa-puzzle-piece', path: '/notes/design-patterns', category: 'java' },
  { id: 'redis-basics', title: 'Redis 基础入门', date: '2024-05-28', icon: 'fa fa-tachometer', path: '/notes/redis-basics', category: 'database' },
  { id: 'vue-reactivity', title: 'Vue 3 响应式系统详解', date: '2024-06-10', icon: 'fa fa-bolt', path: '/notes/vue-reactivity', category: 'vue' },
  { id: 'vue-composition', title: '组合式 API 实战', date: '2024-06-18', icon: 'fa fa-plug', path: '/notes/vue-composition', category: 'vue' },
  { id: 'vue-router4', title: 'Vue Router 4 完全指南', date: '2024-06-25', icon: 'fa fa-map-signs', path: '/notes/vue-router4', category: 'vue' },
  { id: 'pinia-intro', title: 'Pinia 状态管理入门', date: '2024-07-02', icon: 'fa fa-cubes', path: '/notes/pinia-intro', category: 'vue' },
  { id: 'lotus', title: '莲', date: '2026-03-01', icon: 'fa fa-tint', path: '/notes/lotus', category: 'essay' },
  { id: 'learning-journey', title: '学习历程', date: '2026-08-31', icon: 'fa fa-road', path: '/notes/learning-journey', category: 'essay' },
  { id: 'mysql-index', title: 'MySQL 索引详解：从 B+ 树到索引下推', date: '2026-11-04', icon: 'fa fa-key', path: '/notes/mysql-index', category: 'database' },
  { id: 'mysql-txn-lock', title: 'MySQL 事务与锁：从 ACID 到 MVCC', date: '2026-11-05', icon: 'fa fa-lock', path: '/notes/mysql-txn-lock', category: 'database' },
  { id: 'mysql-logs', title: 'MySQL 日志系统：一条 UPDATE 的完整旅程', date: '2026-11-06', icon: 'fa fa-history', path: '/notes/mysql-logs', category: 'database' },
  { id: 'mysql-tuning', title: 'MySQL 性能调优与 SQL 优化实战', date: '2026-11-07', icon: 'fa fa-wrench', path: '/notes/mysql-tuning', category: 'database' },
  { id: 'icarus', title: '蜡翼', date: '2026-11-14', icon: 'fa fa-sun-o', path: '/notes/icarus', category: 'essay' },
];
