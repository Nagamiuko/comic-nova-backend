"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.socketServer = socketServer;
exports.emitToComic = emitToComic;
exports.emitToUser = emitToUser;
exports.emitGlobal = emitGlobal;
function socketServer(req) {
    return req.app.get("io");
}
function emitToComic(req, comicId, event, payload) {
    socketServer(req)?.to(`comic:${comicId}`).emit(event, payload);
}
function emitToUser(req, userId, event, payload) {
    socketServer(req)?.to(`user:${userId}`).emit(event, payload);
}
function emitGlobal(req, event, payload) {
    socketServer(req)?.emit(event, payload);
}
