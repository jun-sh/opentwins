// UI strings (English, Chinese). Elements with data-t get their text from here; app.js calls t() for the rest.
const D = {
  en: {
    title: 'Robot twin PHM', twin: 'Twin', connecting: 'connecting', live: 'live', nodata: 'no joint data',
    hint: 'Drag to orbit, scroll to zoom, click a link to select its joint',
    hint2d: 'Skeleton view: this browser has no WebGL. Open the page in Chrome or Firefox for the full 3D model. Drag to orbit, click a dot to select its joint.',
    signin: 'Sign in', signinHelp: 'Use the Ditto API account (same as the Ditto UI).', user: 'User name', pass: 'Password',
    wrong: 'Wrong user name or password.', noTwins: 'No twins found in namespace lab.robots.', loading: 'Loading 3D model…',
    no3d: '3D view unavailable: {0}. Model files come from scripts/export-robot-model.py (stack/README.md).',
    noModel: 'no 3D model mapped for {0}', unreachable: 'Cannot reach the Ditto API: {0}',
    battery: 'Battery', mode: 'Mode', joint: 'Joint', health: 'Health', state: 'State',
    pick: 'Select a joint in the list or on the model to see its health index, anomaly score and live trends.',
    position: 'Position', torque: 'Torque', windingTemperature: 'Winding temp',
    grafana: 'History in Grafana', last: 'last {0} s shown here',
    hi: 'Health index', score: 'Anomaly score', rul: 'RUL', notEst: 'not estimated', vel: 'Velocity', drv: 'Driver temp',
    rated: 'Rated torque', faultCode: 'Fault code', assessed: 'Assessed', model: 'Model',
    normal: 'normal', watch: 'watch', alert: 'alert', fault: 'fault', stale: 'stale', none: 'not assessed', na: 'n/a',
  },
  zh: {
    title: '机器人数字孪生 · 健康看板', twin: '孪生体', connecting: '连接中', live: '实时', nodata: '无关节数据',
    hint: '拖动旋转，滚轮缩放，点击连杆选中对应关节',
    hint2d: '骨架视图：当前浏览器不支持 WebGL。用 Chrome 或 Firefox 打开可看到完整三维模型。拖动旋转，点击圆点选中关节。',
    signin: '登录', signinHelp: '使用 Ditto API 账号（与 Ditto UI 相同）。', user: '用户名', pass: '密码',
    wrong: '用户名或密码错误。', noTwins: '命名空间 lab.robots 下没有孪生体。', loading: '正在加载三维模型…',
    no3d: '三维视图不可用：{0}。模型文件由 scripts/export-robot-model.py 导出（见 stack/README.md）。',
    noModel: '{0} 没有对应的三维模型', unreachable: '无法访问 Ditto API：{0}',
    battery: '电池', mode: '模式', joint: '关节', health: '健康度', state: '状态',
    pick: '在列表或模型上点选一个关节，查看它的健康指数、异常分和实时曲线。',
    position: '位置', torque: '力矩', windingTemperature: '绕组温度',
    grafana: '在 Grafana 查看历史', last: '此处显示最近 {0} 秒',
    hi: '健康指数', score: '异常分', rul: '剩余寿命', notEst: '未估计', vel: '速度', drv: '驱动器温度',
    rated: '额定力矩', faultCode: '故障码', assessed: '评估时间', model: '模型',
    normal: '正常', watch: '关注', alert: '告警', fault: '故障', stale: '无更新', none: '未评估', na: '未评估',
  },
};

export let lang = localStorage.getItem('phm-lang') || (navigator.language.startsWith('zh') ? 'zh' : 'en');
export const t = (k, ...a) => (D[lang][k] ?? D.en[k] ?? k).replace(/\{(\d)\}/g, (_, i) => a[i]);

export function setLang(l) {
  lang = D[l] ? l : 'en';
  localStorage.setItem('phm-lang', lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
}
