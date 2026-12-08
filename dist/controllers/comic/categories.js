"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAllCategories = getAllCategories;
exports.getCategoryById = getCategoryById;
exports.createCategory = createCategory;
exports.updateCategory = updateCategory;
exports.deleteCategory = deleteCategory;
const prisma_1 = __importDefault(require("@/utils/prisma"));
const events_1 = require("@/realtime/events");
const categorySelect = {
    id: true,
    cid: true,
    name: true,
    icon: true,
    color: true,
    count: true,
    _count: { select: { comics: true } },
};
async function getAllCategories(_req, res) {
    try {
        const categories = await prisma_1.default.categories.findMany({
            orderBy: { name: "asc" },
            select: categorySelect,
        });
        return res.json({ success: true, data: categories });
    }
    catch (error) {
        console.error("Fetch categories failed:", error);
        return res.status(500).json({ success: false, message: "Unable to fetch categories" });
    }
}
async function getCategoryById(req, res) {
    const id = (typeof req.params.id === "string" && req.params.id) ||
        (typeof req.query.cId === "string" && req.query.cId) ||
        "";
    if (!id)
        return res.status(400).json({ success: false, message: "cId is required" });
    try {
        const category = await prisma_1.default.categories.findUnique({ where: { id }, select: categorySelect });
        if (!category)
            return res.status(404).json({ success: false, message: "Category not found" });
        return res.json({ success: true, data: category });
    }
    catch (error) {
        console.error("Fetch category failed:", error);
        return res.status(500).json({ success: false, message: "Unable to fetch category" });
    }
}
async function createCategory(req, res) {
    const cid = typeof req.body?.cid === "string" ? req.body.cid.trim() : "";
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const icon = typeof req.body?.icon === "string" ? req.body.icon.trim() : "";
    const color = typeof req.body?.color === "string" ? req.body.color.trim() : "";
    if (!cid || !name || !icon || !color) {
        return res.status(400).json({ success: false, message: "cid, name, icon, and color are required" });
    }
    try {
        const category = await prisma_1.default.categories.create({
            data: { cid: cid.slice(0, 80), name: name.slice(0, 100), icon: icon.slice(0, 300), color: color.slice(0, 80) },
            select: categorySelect,
        });
        (0, events_1.emitGlobal)(req, "categories:updated", { action: "created", category });
        return res.status(201).json({ success: true, data: category });
    }
    catch (error) {
        if (error?.code === "P2002")
            return res.status(409).json({ success: false, message: "Category already exists" });
        console.error("Create category failed:", error);
        return res.status(500).json({ success: false, message: "Unable to create category" });
    }
}
async function updateCategory(req, res) {
    const id = typeof req.query.cId === "string" ? req.query.cId : typeof req.body?.id === "string" ? req.body.id : "";
    if (!id)
        return res.status(400).json({ success: false, message: "cId is required" });
    const { cid, name, icon, color } = req.body || {};
    const data = {
        ...(typeof cid === "string" ? { cid: cid.trim().slice(0, 80) } : {}),
        ...(typeof name === "string" ? { name: name.trim().slice(0, 100) } : {}),
        ...(typeof icon === "string" ? { icon: icon.trim().slice(0, 300) } : {}),
        ...(typeof color === "string" ? { color: color.trim().slice(0, 80) } : {}),
    };
    if (!Object.keys(data).length)
        return res.status(400).json({ success: false, message: "No category fields supplied" });
    try {
        const category = await prisma_1.default.categories.update({ where: { id }, data, select: categorySelect });
        (0, events_1.emitGlobal)(req, "categories:updated", { action: "updated", category });
        return res.json({ success: true, data: category });
    }
    catch (error) {
        if (error?.code === "P2025")
            return res.status(404).json({ success: false, message: "Category not found" });
        if (error?.code === "P2002")
            return res.status(409).json({ success: false, message: "Category already exists" });
        console.error("Update category failed:", error);
        return res.status(500).json({ success: false, message: "Unable to update category" });
    }
}
async function deleteCategory(req, res) {
    const id = typeof req.query.cId === "string" ? req.query.cId : typeof req.body?.id === "string" ? req.body.id : "";
    if (!id)
        return res.status(400).json({ success: false, message: "cId is required" });
    try {
        await prisma_1.default.categories.delete({ where: { id } });
        (0, events_1.emitGlobal)(req, "categories:updated", { action: "deleted", categoryId: id });
        return res.json({ success: true, message: "Category deleted" });
    }
    catch (error) {
        if (error?.code === "P2025")
            return res.status(404).json({ success: false, message: "Category not found" });
        console.error("Delete category failed:", error);
        return res.status(500).json({ success: false, message: "Unable to delete category" });
    }
}
