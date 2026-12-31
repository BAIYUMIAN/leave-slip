# 第三方组件许可

本仓库包含若干第三方开源组件，均以 MIT 许可分发。以下为各自许可全文。

## Capacitor 与相关插件

- 文件：`android/` 由 `npx cap add android` 生成，依赖声明在 `package.json`
- 来源：https://github.com/ionic-team/capacitor
- 许可：MIT

| 包 | 版本 | 说明 |
| --- | --- | --- |
| @capacitor/core | 8.7.2 | 运行时核心 |
| @capacitor/android | 8.7.2 | 安卓平台实现 |
| @capacitor/app | 8.1.3 | 应用信息与返回键 |
| @capacitor/filesystem | 8.1.7 | 写缓存、下载文件 |
| @capacitor/share | 8.0.4 | 系统分享 |
| @capacitor/status-bar | 8.0.6 | 状态栏高度 |
| @capacitor-community/media | 9.1.0 | 存入系统相册 |
| @capacitor-community/file-opener | 8.0.1 | 拉起系统安装器 |
| @capacitor/cli | 8.7.2 | 仅开发依赖，不进安装包 |
| @capacitor/assets | 4.0.0 | 仅开发依赖，不进安装包 |

以上各包均为 MIT 许可，版权声明见各包内 `LICENSE` 文件与 `node_modules` 对应目录。

```
MIT License

Copyright (c) Ionic

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## WeUI v0.4.2

- 文件：`css/weui.css`（文件首行保留原始许可头）
- 来源：https://github.com/weui/weui
- 许可：MIT

```
The MIT License

Copyright 2016 Tencent, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## modern-screenshot 4.7.0

- 文件：`js/vendor/modern-screenshot.js`（UMD 构建，打包后不含许可头，故在此列出）
- 来源：https://github.com/qq15725/modern-screenshot
- 作者：wxm
- 许可：MIT

```
MIT License

Copyright (c) wxm

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
