const SettingGeneral = require("../../models/settings-general.modal");
const cache = require("../../helpers/cache");

const SETTING_TTL_MS = 2 * 60 * 1000; // 2 phút

module.exports.settingGeneral = async (req, res, next) => {
  try {
    const settingGeneral = await cache.remember("layout:settingGeneral", SETTING_TTL_MS, () =>
      SettingGeneral.findOne({}).lean()
    );
    res.locals.settingGeneral = settingGeneral || {};
    next();
  } catch (err) {
    next(err);
  }
};
