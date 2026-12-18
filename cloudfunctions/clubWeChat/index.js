'use strict';
const cloud = require('wx-server-sdk');
const cb = require('@cloudbase/node-sdk');
const { handle } = require('./identity');
const { clubStore } = require('./shared/club-store');
cloud.init({ env:cloud.DYNAMIC_CURRENT_ENV });

// This function has no HTTP route. Client-supplied userInfo and display
// fields are never used to select the cloud account.
exports.main = async (event,context) => handle({
  event, context, appid:process.env.CLUB_WECHAT_APPID,
  getWXContext:()=>cloud.getWXContext(),
  checkText:args=>cloud.openapi.security.msgSecCheck(args),
  getStore:()=>clubStore(cb.init({ context }).database())
});
