'use strict';

const { Events } = require('discord.js');

module.exports = {
  name: Events.MessageCreate,
  async execute(context, message) {
    if (!message.guild || message.author?.bot) return;
    const settings = context.store.settings(message.guild.id);
    await context.automod.handle(message, settings);
  },
};
