'use strict';

save();
render();
updateTabBadge();
maybeAutoOpenDailyBrief();
maybeAutoBackup();   // P0-3：开启自动备份开关后，打开时若超期则自动下载一份 JSON
_captureShadow();   // 刷新 shadow 到初始化归一化后的状态，避免 init save() 的 flush 误推快照
