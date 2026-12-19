// UI strings (English, Chinese). Elements with data-t get their text from here; the modules call t() for the rest.
const D = {
  en: {
    title: 'Robot twin PHM', fleet: 'Fleet overview', twin: 'Twin', connecting: 'connecting', live: 'live', nodata: 'no joint data',
    hint: 'Drag to orbit, scroll to zoom, click a link to select its joint, double-click to focus it',
    hint2d: 'Skeleton view: this browser has no WebGL. Open the page in Chrome or Firefox for the full 3D model. Drag to orbit, click a dot to select its joint.',
    signin: 'Sign in', signinHelp: 'Use the Ditto API account (same as the Ditto UI).', user: 'User name', pass: 'Password',
    wrong: 'Wrong user name or password.', noTwins: 'No twins found in namespace lab.robots.', loading: 'Loading 3D model…',
    no3d: '3D view unavailable: {0}. Model files come from scripts/export-robot-model.py (stack/README.md).',
    noModel: 'no 3D model mapped for {0}', unreachable: 'Cannot reach the Ditto API: {0}',
    battery: 'Battery', mode: 'Mode', joint: 'Joint', health: 'Health', state: 'State',
    pick: 'Select a joint in the list or on the model to see its health index, anomaly score and trends.',
    position: 'Position', torque: 'Torque', windingTemperature: 'Winding temp',
    grafana: 'Raw telemetry in Grafana', last: 'last {0} s',
    hi: 'Health index', score: 'Anomaly score', rul: 'RUL', notEst: 'not estimated', vel: 'Velocity', drv: 'Driver temp',
    rated: 'Rated torque', faultCode: 'Fault code', assessed: 'Assessed', model: 'Model',
    normal: 'normal', watch: 'watch', alert: 'alert', fault: 'fault', stale: 'stale', none: 'not assessed', na: 'n/a',
    robots: 'Robots online', jointsKpi: 'Joint conditions', openEvents: 'Open events', events24: 'New events, 24 h',
    recentEvents: 'Recent events (7 days)', noEvents: 'No events in the last 7 days.', evStart: 'raised', evEnd: 'recovered after {0}',
    minHealth: 'Lowest health index', minRul: 'Shortest RUL', worst: 'Joints to check', allNormal: 'All joints normal',
    trend24: 'Lowest joint health, 24 h', srcReal: 'Real robot', srcSim: 'MuJoCo simulation', srcIsaac: 'Isaac simulation',
    offline: 'offline', ofN: '{0} of {1}', simAvail: 'fault injection available',
    timeline: 'Event timeline', tlEmpty: 'No events or injected faults in this range.', h6: '6 h', h24: '24 h', d7: '7 days',
    injected: 'injected {0}', detectedAfter: 'detected after {0} min', notDetected: 'not detected yet',
    liveTab: 'Live 60 s', histTab: 'History', focus: 'Focus', reset: 'Reset view',
    healthIndex: 'Health index', anomalyScore: 'Anomaly score', rulHours: 'RUL (h)', temperature: 'Winding temp (°C)', driftSigma: 'Drift (σ)',
    noHist: 'No PHM history for this joint in the range (the worker assesses every 2 min; not all twins are assessed).',
    simTitle: 'Simulation: fault injection',
    simHelp: 'Change the simulated physics of one joint and watch whether, and how fast, PHM notices. Only simulator twins have this panel; nothing here reaches a real robot.',
    simJoint: 'Joint', simKind: 'Fault', friction: 'Friction increase', overheat: 'Overheating', simLevel: 'Severity', simMin: 'Duration',
    inject: 'Inject', clearAll: 'Clear all', noFaults: 'No injected faults.', remaining: '{0} min left',
    simOffline: 'Simulator offline (no heartbeat for 30 s).', sent: 'Sent. The simulator confirms within a few seconds.',
    phmNote: 'PHM assesses every 2 min and raises a condition after 2 assessments over the limit, so expect 4 to 10 min.',
    min: 'min', nActive: '{0} active',
  },
  zh: {
    title: '机器人数字孪生 · 健康看板', fleet: '机群总览', twin: '孪生体', connecting: '连接中', live: '实时', nodata: '无关节数据',
    hint: '拖动旋转，滚轮缩放，单击连杆选中关节，双击聚焦',
    hint2d: '骨架视图：当前浏览器不支持 WebGL。用 Chrome 或 Firefox 打开可看到完整三维模型。拖动旋转，点击圆点选中关节。',
    signin: '登录', signinHelp: '使用 Ditto API 账号（与 Ditto UI 相同）。', user: '用户名', pass: '密码',
    wrong: '用户名或密码错误。', noTwins: '命名空间 lab.robots 下没有孪生体。', loading: '正在加载三维模型…',
    no3d: '三维视图不可用：{0}。模型文件由 scripts/export-robot-model.py 导出（见 stack/README.md）。',
    noModel: '{0} 没有对应的三维模型', unreachable: '无法访问 Ditto API：{0}',
    battery: '电池', mode: '模式', joint: '关节', health: '健康度', state: '状态',
    pick: '在列表或模型上点选一个关节，查看它的健康指数、异常分和趋势。',
    position: '位置', torque: '力矩', windingTemperature: '绕组温度',
    grafana: '在 Grafana 查看原始遥测', last: '最近 {0} 秒',
    hi: '健康指数', score: '异常分', rul: '剩余寿命', notEst: '未估计', vel: '速度', drv: '驱动器温度',
    rated: '额定力矩', faultCode: '故障码', assessed: '评估时间', model: '模型',
    normal: '正常', watch: '关注', alert: '告警', fault: '故障', stale: '无更新', none: '未评估', na: '未评估',
    robots: '在线机器人', jointsKpi: '关节状态', openEvents: '进行中的事件', events24: '24 小时新增事件',
    recentEvents: '最近事件（7 天）', noEvents: '最近 7 天没有事件。', evStart: '进入', evEnd: '恢复，持续 {0}',
    minHealth: '最低健康指数', minRul: '最短剩余寿命', worst: '需关注的关节', allNormal: '所有关节正常',
    trend24: '24 小时各关节最低健康指数', srcReal: '真机', srcSim: 'MuJoCo 仿真', srcIsaac: 'Isaac 仿真',
    offline: '离线', ofN: '{0} / {1}', simAvail: '可注入故障',
    timeline: '事件时间线', tlEmpty: '该时间范围内没有事件或注入的故障。', h6: '6 小时', h24: '24 小时', d7: '7 天',
    injected: '注入{0}', detectedAfter: '{0} 分钟后检出', notDetected: '尚未检出',
    liveTab: '实时 60 秒', histTab: '历史', focus: '聚焦', reset: '复位视角',
    healthIndex: '健康指数', anomalyScore: '异常分', rulHours: '剩余寿命 (h)', temperature: '绕组温度 (°C)', driftSigma: '漂移 (σ)',
    noHist: '该时间范围内此关节没有 PHM 历史（每 2 分钟评估一次；并非所有孪生体都参与评估）。',
    simTitle: '仿真故障注入',
    simHelp: '改变某个关节的仿真物理参数，观察 PHM 能否检出、多快检出。只有仿真孪生体有此面板，这里的操作不会到达真机。',
    simJoint: '关节', simKind: '故障类型', friction: '摩擦增大', overheat: '过热', simLevel: '强度', simMin: '持续',
    inject: '注入', clearAll: '全部清除', noFaults: '当前没有注入的故障。', remaining: '剩余 {0} 分钟',
    simOffline: '仿真器离线（30 秒没有心跳）。', sent: '已发送，仿真器几秒内确认。',
    phmNote: 'PHM 每 2 分钟评估一次，连续两次超限才改变状态，通常 4–10 分钟内检出。',
    min: '分钟', nActive: '{0} 个进行中',
  },
};

export let lang = localStorage.getItem('phm-lang') || (navigator.language.startsWith('zh') ? 'zh' : 'en');
export const t = (k, ...a) => (D[lang][k] ?? D.en[k] ?? k).replace(/\{(\d)\}/g, (_, i) => a[i]);
export const dur = (s) => (s >= 86400 ? `${(s / 86400).toFixed(1)} d` : s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 60)} ${t('min')}`);
export const when = (ms) => new Date(ms).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function setLang(l) {
  lang = D[l] ? l : 'en';
  localStorage.setItem('phm-lang', lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
}
