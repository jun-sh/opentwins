// UI strings (English, Chinese). Elements with data-t get their text from here; the modules call t() for the rest.
const D = {
  en: {
    title: 'Robot twin PHM', brand: 'Twin PHM', navFleet: 'Fleet', navAlerts: 'Alerts', fleet: 'Fleet',
    twin: 'Twin', connecting: 'connecting', live: 'live', nodata: 'no joint data', offline: 'offline',
    hint: 'Drag to orbit · scroll to zoom · click a link to select · double-click to focus',
    hint2d: 'Skeleton view: this browser has no WebGL. Open the page in Chrome or Firefox for the full 3D model.',
    signin: 'Sign in', signinHelp: 'Use the Ditto API account (same as the Ditto UI).', user: 'User name', pass: 'Password',
    wrong: 'Wrong user name or password.', noTwins: 'No twins found in namespace lab.robots.', loading: 'Loading 3D model…',
    no3d: '3D view unavailable: {0}. Model files come from scripts/export-robot-model.py (stack/README.md).',
    noModel: 'no 3D model mapped for {0}', unreachable: 'Cannot reach the Ditto API: {0}',
    battery: 'Battery', mode: 'Mode', joint: 'Joint', health: 'Health', state: 'State',
    pick: 'Select a joint in the list or on the model.',
    position: 'Position', torque: 'Torque', windingTemperature: 'Winding temp',
    grafana: 'Raw telemetry in Grafana', hi: 'Health index', score: 'Anomaly score', rul: 'RUL', notEst: 'not estimated',
    vel: 'Velocity', drv: 'Driver temp', rated: 'Rated torque', faultCode: 'Fault code', assessed: 'Assessed', model: 'Model',
    normal: 'Normal', watch: 'Watch', alert: 'Alert', fault: 'Fault', stale: 'Stale', none: 'Not assessed', na: 'n/a',
    robots: 'Robots online', jointsKpi: 'Joint conditions', openEvents: 'Active alerts', events24: 'New alerts, 24 h',
    srcReal: 'Real robot', srcSim: 'MuJoCo sim', srcIsaac: 'Isaac sim', ofN: '{0} / {1}', simAvail: 'fault injection',
    colState: 'Status', colRobot: 'Robot', colSource: 'Source', colHealth: 'Lowest health', colRul: 'Shortest RUL',
    colAlerts: 'Active alerts', colTrend: 'Health trend', colJoints: 'Joints', activeAlerts: 'Active alerts', viewAll: 'View all',
    noActive: 'No active alerts.', h6: '6 h', h24: '24 h', d7: '7 d',
    timeline: 'Timeline', trends: 'Trends', tabJoints: 'Joints', tabAlerts: 'Alerts', tabSim: 'Simulation',
    tlEmpty: 'No events or injected faults in this range.', injected: 'injected {0}',
    detectedAfter: 'detected after {0} min', notDetected: 'not detected yet', liveTab: 'Live 60 s', focus: 'Focus', reset: 'Reset view',
    healthIndex: 'Health index', anomalyScore: 'Anomaly score', rulHours: 'RUL (h)', temperature: 'Winding temp (°C)', driftSigma: 'Drift (σ)',
    noHist: 'No PHM history for this joint in the range (assessed every 2 min; not all twins are assessed).',
    trendsFor: '{0} · PHM history', pickTrend: 'Select a joint to see its PHM history.',
    simTitle: 'Fault injection', simLegend: 'Injected fault',
    simHelp: 'Change the simulated physics of one joint and watch whether, and how fast, PHM notices. Only simulator twins have this tab; nothing here reaches a real robot.',
    simJoint: 'Joint', simKind: 'Fault', friction: 'Friction increase', overheat: 'Overheating', simLevel: 'Severity', simMin: 'Duration',
    inject: 'Inject fault', clearAll: 'Clear all', noFaults: 'No injected faults.', remaining: '{0} min left',
    simOffline: 'Simulator offline (no heartbeat for 30 s).', sent: 'Sent. The simulator confirms within a few seconds.',
    phmNote: 'PHM assesses every 2 min and raises a condition after 2 assessments over the limit: expect 4 to 10 min.',
    min: 'min', nActive: '{0} active',
    alertsTitle: 'Alerts', alertsSub: 'PHM condition episodes per joint: all active ones and those of the last 7 days.',
    active: 'Active', recovered: 'Recovered', ack: 'Acknowledge', acked: 'Acknowledged', for: 'for {0}',
    open: 'Active', unacked: 'Unacknowledged', all: 'All', prio: 'Priority', alarm: 'Alert', status: 'Status',
    started: 'Started', ackCol: 'Ack', noAlerts: 'No alerts match the filter.',
    ackNote: 'Acknowledgements are stored in this browser only (the stack has no alarm store yet).',
  },
  zh: {
    title: '机器人数字孪生 · 健康管理', brand: '孪生 PHM', navFleet: '机群', navAlerts: '告警', fleet: '机群',
    twin: '孪生体', connecting: '连接中', live: '实时', nodata: '无关节数据', offline: '离线',
    hint: '拖动旋转 · 滚轮缩放 · 单击连杆选中 · 双击聚焦',
    hint2d: '骨架视图：当前浏览器不支持 WebGL。用 Chrome 或 Firefox 打开可看到完整三维模型。',
    signin: '登录', signinHelp: '使用 Ditto API 账号（与 Ditto UI 相同）。', user: '用户名', pass: '密码',
    wrong: '用户名或密码错误。', noTwins: '命名空间 lab.robots 下没有孪生体。', loading: '正在加载三维模型…',
    no3d: '三维视图不可用：{0}。模型文件由 scripts/export-robot-model.py 导出（见 stack/README.md）。',
    noModel: '{0} 没有对应的三维模型', unreachable: '无法访问 Ditto API：{0}',
    battery: '电池', mode: '模式', joint: '关节', health: '健康度', state: '状态',
    pick: '在列表或模型上点选一个关节。',
    position: '位置', torque: '力矩', windingTemperature: '绕组温度',
    grafana: '在 Grafana 查看原始遥测', hi: '健康指数', score: '异常分', rul: '剩余寿命', notEst: '未估计',
    vel: '速度', drv: '驱动器温度', rated: '额定力矩', faultCode: '故障码', assessed: '评估时间', model: '模型',
    normal: '正常', watch: '关注', alert: '告警', fault: '故障', stale: '无更新', none: '未评估', na: '未评估',
    robots: '在线机器人', jointsKpi: '关节状态', openEvents: '活动告警', events24: '24 小时新增告警',
    srcReal: '真机', srcSim: 'MuJoCo 仿真', srcIsaac: 'Isaac 仿真', ofN: '{0} / {1}', simAvail: '可注入故障',
    colState: '状态', colRobot: '机器人', colSource: '数据来源', colHealth: '最低健康指数', colRul: '最短剩余寿命',
    colAlerts: '活动告警', colTrend: '健康趋势', colJoints: '关节', activeAlerts: '活动告警', viewAll: '查看全部',
    noActive: '没有活动告警。', h6: '6 小时', h24: '24 小时', d7: '7 天',
    timeline: '时间线', trends: '趋势', tabJoints: '关节', tabAlerts: '告警', tabSim: '仿真',
    tlEmpty: '该时间范围内没有事件或注入的故障。', injected: '注入{0}',
    detectedAfter: '{0} 分钟后检出', notDetected: '尚未检出', liveTab: '实时 60 秒', focus: '聚焦', reset: '复位视角',
    healthIndex: '健康指数', anomalyScore: '异常分', rulHours: '剩余寿命 (h)', temperature: '绕组温度 (°C)', driftSigma: '漂移 (σ)',
    noHist: '该时间范围内此关节没有 PHM 历史（每 2 分钟评估一次；并非所有孪生体都参与评估）。',
    trendsFor: '{0} · PHM 历史', pickTrend: '选择一个关节查看它的 PHM 历史。',
    simTitle: '故障注入', simLegend: '注入的故障',
    simHelp: '改变某个关节的仿真物理参数，观察 PHM 能否检出、多快检出。只有仿真孪生体有此标签页，这里的操作不会到达真机。',
    simJoint: '关节', simKind: '故障类型', friction: '摩擦增大', overheat: '过热', simLevel: '强度', simMin: '持续',
    inject: '注入故障', clearAll: '全部清除', noFaults: '当前没有注入的故障。', remaining: '剩余 {0} 分钟',
    simOffline: '仿真器离线（30 秒没有心跳）。', sent: '已发送，仿真器几秒内确认。',
    phmNote: 'PHM 每 2 分钟评估一次，连续两次超限才改变状态，通常 4–10 分钟内检出。',
    min: '分钟', nActive: '{0} 个进行中',
    alertsTitle: '告警', alertsSub: '按关节归并的 PHM 状态事件：所有进行中的，以及最近 7 天内的。',
    active: '进行中', recovered: '已恢复', ack: '确认', acked: '已确认', for: '持续 {0}',
    open: '进行中', unacked: '未确认', all: '全部', prio: '优先级', alarm: '告警', status: '状态',
    started: '开始时间', ackCol: '确认', noAlerts: '没有符合条件的告警。',
    ackNote: '确认状态只保存在本浏览器（栈里还没有告警存储）。',
  },
};

export let lang = localStorage.getItem('phm-lang') || (navigator.language.startsWith('zh') ? 'zh' : 'en');
export const t = (k, ...a) => (D[lang][k] ?? D.en[k] ?? k).replace(/\{(\d)\}/g, (_, i) => a[i]);
export const dur = (s) => (s >= 86400 ? `${(s / 86400).toFixed(1)} d` : s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.max(1, Math.round(s / 60))} ${t('min')}`);
export const when = (ms) => new Date(ms).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function setLang(l) {
  lang = D[l] ? l : 'en';
  localStorage.setItem('phm-lang', lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
}
