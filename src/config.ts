/**
 * 品牌与构建开关的唯一来源。
 *
 * 以后要改产品名、换成自己的仓库地址、开关自动更新，都只需要动这个文件。
 */

/** 产品名（安装包、窗口标题、关于页等处显示）。 */
export const APP_NAME = 'VNGedi';

/** 一句话定位，用于安装包描述与关于页。 */
export const APP_TAGLINE = '面向视觉小说（VNG）的存档编辑器';

/** 本项目自己的仓库地址（发布页、Issue、源码都从这里派生）。 */
export const PROJECT_REPO = 'https://github.com/lswqwsl/VNGedi';

/** 本项目自己的官网地址。 */
export const PROJECT_SITE = 'https://lswqwsl.github.io/VNGedi/';

/**
 * 是否启用自动更新。
 *
 * 默认关闭：自动更新要求发布端持有与 tauri.conf.json 里 pubkey 配对的私钥，
 * 没有私钥时开着只会让客户端检查失败。按 README 的「启用自动更新」一节
 * 生成自己的密钥后再改为 true，并同步打开 tauri.conf.json 里的
 * active / createUpdaterArtifacts。
 */
export const UPDATES_ENABLED = false;

/**
 * 开源许可说明。
 *
 * 本程序的代码基础来自一个 Apache-2.0 许可的开源项目。Apache-2.0 第 4 条要求
 * 保留许可证与版权声明、并声明修改过文件，因此 LICENSE 与 NOTICE 两个文件
 * 必须随源码和安装包一起分发；产品名、图标、界面文案、链接则完全可以按自己的
 * 品牌重做（许可证第 6 条明确不授予商标权，原项目名本就不能继续使用）。
 */
export const LICENSE_NAME = 'Apache License 2.0';
