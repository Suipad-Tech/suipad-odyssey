// botInstance.js
import TelegramBot from 'node-telegram-bot-api';
const tg_token = "";
let bot;

function initBot() {
    if (!bot) {
        bot = new TelegramBot(tg_token, { polling: true });
    }
    return bot;
}

function getBot() {
    return bot || initBot();
}

export {getBot}
// code cleanup
// fix edge case
// code cleanup
// improve error message
