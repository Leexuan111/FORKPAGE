import type { Book } from "./types";
import { builtinMetas } from "./builtin";
import {
  tianmingTree,
  tianmingEntry,
  TIANMING_TREE_VERSION,
} from "./tianming";

/**
 * 动态加载内置书的完整版本：把随版本烘焙的预制分支树合并到轻量元信息上。
 * 仅在打开内置书、或启动时发现本机存在内置书存档需要升级合并时才 import 本模块，
 * 因此 arc0–arc6（约 148 节点）会进入独立异步 chunk，不阻塞首屏。
 */
export function loadBuiltinBook(id = "tianming"): Book {
  const meta = builtinMetas.find((b) => b.id === id);
  if (!meta) throw new Error("未知的内置书：" + id);
  return {
    ...meta,
    nodes: tianmingTree,
    current: tianmingEntry,
    treeVersion: TIANMING_TREE_VERSION,
  };
}
