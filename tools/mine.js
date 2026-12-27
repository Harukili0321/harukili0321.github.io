// 仅自己可见的图：原图、缩略图、抠好的图、连同名字，都锁成 public/mine/ 里的小文件，只有带着钥匙的浏览器打得开（src/pictures.js）。
// 钥匙和锁 /me.bin 的是同一把，放在旁边的私密仓库 personal-site-backend 里，这个公开仓库里没有。
// 别人从这里只看得出有几个锁着的文件、各有多大
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const LIST = "list.bin", FILES = ["url", "thumb", "full", "cut"]; // 一张图最多四个文件，网页拿它们和公开的图一样用

/** 前 12 字节是随机数，中间是密文，最后 16 字节是校验码，和 me.bin 一样 */
function lock(key, buf) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-128-gcm", key, iv);
  return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]);
}
/** 钥匙不对就报错 */
function unlock(key, box) {
  const d = crypto.createDecipheriv("aes-128-gcm", key, box.subarray(0, 12)).setAuthTag(box.subarray(-16));
  return Buffer.concat([d.update(box.subarray(12, -16)), d.final()]);
}

/** 找钥匙：私密仓库在网站文件夹旁边。这台电脑上没有就返回 null */
function find(root) {
  const file = ["..", "../.."].map(d => path.resolve(root, d, "personal-site-backend/key")).find(f => fs.existsSync(f));
  return file ? Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex") : null;
}

/** 打开放图的柜子，没有钥匙返回 null。items 是锁着的图，新的在前，改完要 save() */
export function vault(root, key = find(root)) {
  if (!key) return null;
  const at = url => path.join(root, "public/mine", path.basename(url)), read = url => unlock(key, fs.readFileSync(at(url)));
  const items = fs.existsSync(at(LIST)) ? JSON.parse(read(LIST).toString()) : [];
  const v = {
    items, read,
    /** 锁一个文件进去，返回它在网站上的地址。每次都用新名字，浏览器不会拿存着的旧文件来开 */
    put(buf, ext) {
      const url = `/mine/${crypto.randomBytes(8).toString("hex")}.${ext}.bin`;
      fs.mkdirSync(path.dirname(at(url)), { recursive: true });
      fs.writeFileSync(at(url), lock(key, buf));
      return url;
    },
    drop(...urls) { for (const u of urls) if (u) fs.rmSync(at(u), { force: true }); },
    /** 拿掉一张 */
    remove(item) { items.splice(items.indexOf(item), 1); v.drop(...FILES.map(k => item[k])); },
    save() {
      fs.mkdirSync(path.dirname(at(LIST)), { recursive: true });
      if (items.length) fs.writeFileSync(at(LIST), lock(key, Buffer.from(JSON.stringify(items)))); else fs.rmSync(at(LIST), { force: true });
    },
    /** 换钥匙：全部用新的重新锁一遍。新的都写好了才删旧的，中途断了也不丢图 */
    rekey(to) {
      const old = items.flatMap(p => FILES.map(k => p[k]).filter(Boolean)), open = new Map(old.map(u => [u, read(u)]));
      key = to;
      for (const p of items) for (const k of FILES) if (p[k]) p[k] = v.put(open.get(p[k]), p[k].split(".").at(-2));
      v.save();
      v.drop(...old);
      return items.length;
    },
  };
  return v;
}
