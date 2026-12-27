# 玉兰 · 三维试衣间

**在 Blender 里换装、播放动作和棚拍，只需打开 [outputs/Yulan.blend](outputs/Yulan.blend)。** 该文件内嵌人物、服饰、骨架、五段动作、45 张贴图和摄影棚，可单独复制使用。

日常使用只需 [离线网页](outputs/index.html) 或 [Blender 主工程](outputs/Yulan.blend)。`outputs` 中的其余四个 `.blend` 文件用于重建主工程，`Dress-03.glb` 供独立导入和服装校验。文中提到的 PNG 预览和对比图是可选输出，默认不附带。

用 Chrome 或 Edge 打开 `outputs/index.html`。这个单文件已内嵌角色、摄影棚、贴图、Three.js 和布料缓存，支持断网运行。手机可通过静态站点访问同一个页面。需要浏览器支持 WebGL 2 和 DecompressionStream。

载入时会显示轻摆的衣架和玉兰花。人物与摄影棚的第一帧画好后，载入画面在 380 毫秒内淡出，试衣间面板随后可操作。系统开启“减少动态效果”时，页面使用静态提示并直接进入试衣间。

## 人物动作

在换装面板顶部点 **人物动作**。默认静止，首次打开动作面板时会从半身退到全身，方便看清抬手和重心变化。选择卡片即可播放。

| 动作 | 时长 | 网页默认行为 | Blender 起始帧 |
| --- | --- | --- | --- |
| 自然呼吸 | 4.8 秒 | 胸廓和肩颈轻微起伏，循环 | 1 |
| 左右转头 | 6.4 秒 | 向两侧转头后回正，循环 | 145 |
| 单手叉腰 | 4.4 秒 | 抬手，在 1.8 秒处停住 | 337 |
| 侧身回眸 | 5.2 秒 | 躯干先转，头部回望，在 2 秒处停住 | 469 |
| 重心转移 | 6 秒 | 左右换重心，双脚着地，循环 | 625 |

- 暂停会保留当前画面。拖动进度条可选任意时刻。「定格」直接跳到示范姿势，按播放继续完成动作。可选 0.5、1 或 1.5 倍速。勾选「循环播放」可连续演示整段动作。
- 点「返回换装」或直接选服装分类，当前动作和进度会保留。选择「自然站立」可复位。开启系统的减少动态效果后，叉腰和回眸直接显示定格姿势。
- 展开「手指微调」，先选左右手和手指，分别调整指根、中段和指尖。向左伸展，向右弯曲，数值表示相对当前动作的偏移角度。靠近腰部时系统会减小向内弯曲的幅度。选「手部特写」可以在播放中跟随所选手，拖动可绕手观察。「返回视角」恢复原取景。
- 手指微调会保留到本次页面关闭或刷新，切换动作、换装和恢复站姿时继续生效。用「重置双手」一次清除全部偏移。
- 「实时布料」默认开启。试着播放「重心转移」并改变倍速，看裙摆随身体转向后回落。关闭时裙子和袖子仍随人物动作变形，额外摆动停止。暂停可保留当前布料形状，拖进度条或点「定格」会读取对应时刻的预计算形状。
- 进入「丝袜」时会暂时回到站姿，方便拖动和定位。离开后恢复原来的播放或暂停状态，保留材质及已有裂口。
- Blender 在第 1 帧按空格可以连续预览五段动作，时间轴长 804 帧，帧率为 30 fps。切换单段时先回第 1 帧，在大纲中选中 `ARM_Yulan`，在动作编辑器里选择 `AN_Yulan_` 开头的动作。恢复完整预览时选择「玉兰 · 动作预览」。

## Blender 单文件换装

1. 在 Blender 5.3 打开 `outputs/Yulan.blend`。默认选中 `CTRL_玉兰换装`，也可在大纲视图中按名称搜索它。打开右侧「物体属性 → 自定义属性」。
2. 在「01 款式」选「分体搭配」时，用「02 上装」和「03 下装」混搭。选「紫藤蕾丝裙」或「月蓝长裙」会收起分体装，切回「分体搭配」会恢复之前的选择。
3. 在「04 鞋履」选择方扣跟鞋、马衔扣乐福鞋或黑色红底高跟鞋，用「05 丝袜」决定是否穿袜。选择「光脚」会同时脱下鞋袜，选择「只穿丝袜」会显示包覆脚趾的袜面。这两项优先于开关，换回任一双鞋后恢复「05 丝袜」的设置。
4. 按 F12 渲染当前搭配，默认全身。可在场景属性里更换肖像或棚景相机。旋转或移动控制器，人物和衣物会一起跟随。

「资产浏览器 → 当前文件」中有九个带缩略图的单品集合。四套分体搭配和两款连衣裙各有八种鞋袜状态，共 48 种穿搭状态。衣物已放在人物身上，直接用控制器选择即可。手动拖入资产会增加实例，单独关闭集合也可能影响自动显隐。换装使用 Blender 原生驱动器，无需安装插件或启用 Python 自动运行。

### 人物与文件组织

原有几个工程分别存着本地人物副本，脸部和首饰的版本也有差异。主文件使用 `Weave.blend` 的精修人物和原装，取 `Wardrobe.blend` 的针织衫、百褶裙、腰封与乐福鞋，取 `Dress.blend` 的蕾丝衣片、肩臂与内衬，保留 `Studio.blend` 的布光、相机和肖像材质。各项都保存在主文件中。

| 集合 | 共用与切换方式 |
| --- | --- |
| 01 玉兰 | 头部、发型、首饰和双腿各保留一份。手部和肩颈按服装切换，露肩造型使用同一套颈部贴合与肤色过渡。 |
| 02 上装、03 下装 | 上下装独立。只有一字领针织衫配金边褶裙时显示混搭腰封。 |
| 04 连衣裙 | 两款裙子引用同一组 14 个蕾丝裙身部件，分别使用短衬和长衬。月蓝配色由材质控制，黑色肩带、包边与腰带保留原色。 |
| 05 鞋履、06 丝袜 | 三双鞋可搭配任一套衣服。脱鞋时双脚平放。换上红底鞋时，足弓、脚背、后跟和包脚袜面一起切换到抬跟姿态。腿部袜面各保留 10 个原有形态键，新增「平放脚踝」形态键，选择「只穿丝袜」或穿上红底鞋时自动衔接脚部袜面。 |
| 07 摄影棚 | 共用一座摄影棚、三台相机、四个面光源。 |
| 08 人物动作 | 157 根变形骨骼（含 30 根手指骨骼和 68 根布料控制骨骼），另有 8 根隐藏的手臂辅助骨骼。骨架跟随换装控制器，67 个部件保留各自的显隐和绑定。 |

五段动作每秒采样 30 次，网页在相邻姿势之间进行三次插值，双脚保持着地。头、肩、腕和重心的动作错开起落。网页在自动定格前会减速，继续播放时平滑起步。抬手途中切换动作，手会沿原来的弧线减速后再放下。手已经贴腰时切换动作，手会先离开衣物，再过渡到下一段动作。连续切换时会延续上一帧的运动方向。暂停会保留过渡中的姿势。

叉腰时，手腕沿弧线靠近腰侧，肩肘按手腕位置和弯曲方向联动。裸臂、绣花袖、针织袖各用 11 段骨骼控制肘部曲面，针织翻领另有一个支撑点。保留原手腕、手掌和拇指，按左右手各自的长度和弯曲方向重建另外四指，指缝只在根部相连。十指各有三段骨骼，指尖跟随掌心逐步伸展和回收。可在 Blender 的姿态模式下按名称选择骨骼，例如左手食指的 `L_index`、`L_index_mid`、`L_index_tip`。网页的微调只作用于本次预览，手动调节不会写回 Blender。

叉腰按绣花上装、针织上装和束腰连衣裙分别计算手腕位置。切换服装时，Blender 和网页都会选用匹配的手臂姿势。两条连衣裙共用修补后的肩臂、腋下、腰侧和裙褶。大幅度自行抬臂或扭身时，肩缝和袖肘仍可能露出接缝或穿插。新增衣物时应按站姿贴合、配置顶点权重，再逐段检查领口、袖口、腰部和裙下遮挡。

网页以每秒 120 步计算布料运动。裙腰固定，下面四圈共 64 个控制点带动裙摆、内衬、花边与金边，使用大腿和手掌的简化碰撞体限制穿插。左右袖各有两个控制点，肩缝、肘窝和袖口保持原有贴合。模拟范围限于裙摆和袖子松量，未逐片计算布料之间的碰撞。Blender 的五段动作内置默认参数下的布料关键帧，播放时无需运行脚本。网页在连续播放时根据服装和实际速度实时计算，因此与 Blender 定格可能略有差异。

原工程继续作为重建来源，`tools/bake.py` 在布料采样时生成 `work/ClothLab.blend`。仅检查现有 Blender 主文件和动作时，运行下方两个 `tests/` 脚本即可。**第一条命令会覆盖主工程和网页动作数据**，手工改动请先另存。重建时需先安装 Node.js，在项目目录执行 `npm install`，确保 Blender 可从 PATH 调用 `node` 来计算布料关键帧。还需要四个来源工程、鞋履模型、网页的 `form.glb`、`knit.glb`、`dress.glb` 和 `assets/closet-previews.json`。骨骼权重按导出顶点顺序保存。重新导出上述人物或衣物几何后，先重新装配主工程，再打包网页。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/assemble_yulan.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tests/yulan_master.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tests/motion_blender.py
npm run build
node tools/pose_previews.mjs
npm run build
npm run test:motion
```

仓库已附鞋履模型。仅重新生成该模型时，`tools/footwear.py` 需要 `outputs/Weave.blend` 和相邻项目的 `../2026123101_jianmo/clayModel.glb`。脚本截取双脚，按玉兰的脚踝位置贴合，生成包脚袜面和独立建模的红底鞋。可用以下命令指定原始模型路径。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/footwear.py -- ../2026123101_jianmo/clayModel.glb
```

### 足长与红底鞋尺码

项目设定身高 170 厘米，含发型的模型总高约 169.9 厘米。依据 [Zhang 等对 13,706 名成年女性的统计数据](https://files.core.ac.uk/download/pdf/81828774.pdf#page=3)，用女性组身高、右足长的均值、标准差和相关系数作线性估计，得到 `22.249 + 0.565 × (1.130 / 5.879) × (170 − 155.253) ≈ 23.85` 厘米。身高只能给出参考范围，本角色取足长 **24 厘米**。按[连卡佛的 Valentino Garavani Rockstud 踝带鞋尺码表](https://www.lanecrawford.com.hk/product/productSizeGuide.jsp?productid=EEB485)选用 **CN 240 / IT 38**。参考款跟高不同，本项目保留 6 厘米细跟，鞋楦为本角色单独建模。

光脚时按[品牌的测量方法](https://www.valentino.com/en-qa/help/customercare/sizeguide/women-sizes)取脚跟到最长脚趾的地面投影。穿鞋时沿鞋垫中线量弧长，并按鞋的纵轴量水平外长。三者分别约为 24.0、25.9、25.3 厘米。鞋头前方留有收尖空间。抬跟时鞋内脚趾采用合并的轮廓，脚背、后跟和丝袜随鞋款一起切换。

## 摄影棚与镜头

打开网页时，人物以半身肖像居中展示。暖珍珠灰背景纸从墙面连续弯到地面。主光在左前方，右边用反光板补光，右后方的条形柔光箱给头发和肩部勾出亮边。

| 视角 | 如何使用 |
| --- | --- |
| 半身 | 回到默认肖像。焦点在眼睛附近，头饰、刺绣和衣领都能看到。 |
| 全身 | 从头到脚查看搭配。选择连衣裙会回到全身，半身画面下选下装或鞋履也会自动退远。 |
| 近景 | 根据当前分类查看服装、裙摆或鞋履。 |
| 棚景 | 查看背景纸、柔光箱、灯架和反光板。拖动可转动人物，滚轮可调整取景。 |

右上角按钮可收起面板。网页实拍见 `outputs/Preview.png`、`outputs/Mobile.png` 和 `outputs/Room.png`。

### 原始摄影棚工程

在 `outputs/Studio.blend` 里按 F12 渲染默认肖像。工程使用米制，Z 轴向上，人物脚下是棚景中心。可在场景属性中选择 `CAM_Portrait`（85 mm，f/2.4）、`CAM_FullLength`（60 mm）或 `CAM_BehindTheScenes`（43 mm）。移动对应的对焦物体可调整焦平面。人物使用原始套装和已打包的贴图，网页中的即时搭配不会自动写回 Blender。

网页读取 Blender 导出的棚景模型和灯位，保留可交互的角色。为保持原有鼠标拾取精度，半身和全身使用正交取景，棚景使用透视相机。WebGL 用矩形面光源、背景纸明暗渐变、接触阴影和深度缓冲模拟布光与景深。离线渲染使用 Cycles 和 AgX，反射、阴影和景深会有差异。近看时皮肤及发丝细节还取决于原始角色的贴图分辨率。

在项目根目录运行以下命令可以重建、验证和打包摄影棚。重建会覆盖同名工程及模型，手工调整过的版本请先另存。只修改网页时可以直接执行后两条命令。

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/studio.py
blender --factory-startup -b outputs/Studio.blend --python-exit-code 1 -P tests/studio.py
npm run build
node tests/room.mjs
```

设置环境变量 `SAVE_STUDIO=1` 再执行 `node tests/room.mjs` 会同时更新三张网页截图。测试按投影位置检查头顶留白、眼睛和腰线、面板遮挡以及全身取景。

### 共享头部、发钗与耳饰

`outputs/Portrait-detail.png` 是网页中的正面近景。`outputs/Portrait-repair.png` 对比同一镜头下的双眼、两侧鬓发和耳环以及俯视发色。所有服装使用同一套头部模型。

- `tools/hairpin.py` 在 `SM_Detail_17` 中重建金边花瓣、珠蕊、钗杆、双叶和青玉坠。选择 `Hairpin` 顶点组即可单独编辑发钗。`outputs/Hairpin.png` 展示相同角度下的新旧效果。
- `tools/comb.py` 根据原发型重建头顶表面，发丝从中分处向后梳拢，后髻沿盘绕的发束铺设纹理。额角、鬓发和发髻的散发用两端收细的网格表示。
- `src/hair.js` 沿发束方向计算反光，根据屏幕上的宽度绘制细发。发型固定，未做逐根动态模拟。`outputs/Hair.png` 可查看网页同视角的前后对比。
- `tools/jewelry.py` 在原耳垂处切除粘连的旧耳坠，重建花形耳钉、连接环、金托和青玉水滴。Blender 中可通过 `SM_Detail_17` 上的 `Earring.L`、`Earring.R` 顶点组分别选中两侧耳环。
- `tools/portrait.py` 对眼睑进行局部曲面拟合，重新投射正面可见的眼部纹理，并修复耳边和面颊上的残色。眼部沿用原角色的虹膜和睫毛贴图。
- 同一脚本中的 `close_lips` 局部调整上下唇接触处的深度，使凹线与原有唇色贴图对齐。面部贴图、UV 和肤色保持原样。

从原始的 `assets/Yulan.base.blend` 重建时，`tools/model.py` 会自动执行上述处理。随后依次运行 `tools/studio.py`、`tools/assemble_yulan.py` 和 `npm run build`，更新摄影棚、骨骼权重和网页。执行 `node tests/portrait.mjs` 可以离线检查双眼曲面、耳饰、换装和移动端贴图尺寸。需要生成修复前后对比图时，将环境变量 `HEAD_BASELINE` 设为旧版网页路径再运行此测试。指定 `HAIR_BASELINE` 可单独重拍发型对比图，指定 `LIP_BASELINE` 可重拍唇部对比图。

## 服装搭配

打开网页即进入「服装搭配」。右侧面板可以收起，手机竖屏时面板移到底部。四套预设的全身对比见 `outputs/Looks.png`。

| 预设 | 上装 | 下装 | 鞋履 |
| --- | --- | --- | --- |
| 玉兰映翠 | 盘扣绣花衫 | 金边褶裙 | 方扣跟鞋 |
| 云白烟灰 | 一字领针织衫 | 高腰百褶裙 | 马衔扣乐福鞋 |
| 绛红流金 | 枣红真丝绣花衫 | 墨黑丝绒百褶裙 | 枣红亮皮跟鞋 |
| 雾蓝月白 | 雾蓝针织衫 | 霜白棉麻金边褶裙 | 可可色麂皮乐福鞋 |

- 点「套装」整套切换，点「上装」「下装」「连衣裙」或「鞋履」单独选款。四套分体装与三双鞋可组成 12 种穿鞋搭配。
- 在「鞋履」选「光脚」会露出双脚。选「只穿丝袜」可让袜面包住脚趾。光脚进入「丝袜」页时，会自动选中「只看腿部原肤」。取消勾选或修改袜面材质即可切到「只穿丝袜」。袜面颜色、厚度和破损记录在切换时保留。
- 黑色红底高跟鞋的跟高为 6 厘米，从鞋跟底端量到后掌红色外底的下表面。黑色漆皮鞋面保留金色方锥铆钉、三道横带和中央 T 带，足弓两侧镂空。抬跟时薄丝袜在脚背处略微透肤，可在「丝袜」页调节厚度。点「查看红底」可从侧后方观察鞋底。换回方扣跟鞋或马衔扣乐福鞋时恢复先前的配色和面料。
- 上下装、连衣裙与原有两双鞋提供原色及七种染色。上下装和连衣裙可选原面料、真丝、棉麻、针织和丝绒，方扣跟鞋和乐福鞋可选原面料、亮皮和麂皮。网页通过反光、粗糙度和织纹模拟面料外观，服装版型固定。
- 「随机搭配」会在配色组合中选择新款式。「恢复原搭」只还原服装。切换套装或改色都保留人物、视角及丝袜的颜色、D 数、破损和撤销记录。刷新网页后恢复默认状态。
- 拖动人物或背景可旋转。「环绕预览」可随时暂停。选择单品分类后点「近景」，切换分类时取景会跟随单品。点「全身」或「重置视角」返回。
- 分体造型沿用 01 的角色。盘扣绣花衫保留原梅花刺绣，清理了花枝旁的白斑和下摆黑边。一字领针织衫按原轮廓重新贴合肩线、袖口与收腰，翻领和衣身使用连续罗纹。极近观看时原刺绣的细节仍受扫描清晰度限制。
- 金边褶裙的两道金边沿裙褶环绕一周。高腰百褶裙和金边褶裙都增加了内折边与连续腰头。共用手部的指尖向外微调，最大约 8 毫米，避免碰入裙褶。两双鞋重新贴合脚背，包边和金属扣均为独立成形的网格。
- 服装按现有姿态预先贴合。上装、裙子和鞋履没有实时布料碰撞模拟。加入其它 Tripo 模型需根据分件、尺寸与姿态配准，再加入服装库。

### 连衣裙

点「连衣裙」切到全身视角，人物保留当前朝向。先选款式再调色和面料。紫藤蕾丝裙取自 03 的原款，月蓝长裙在同一件蕾丝裙上加长了内衬、调整了裙摆并配上蓝色。两款分别记住自己的配色与面料。

| 操作 | 穿搭变化 |
| --- | --- |
| 分体搭配时选连衣裙 | 记住两件单品，换上连衣裙 |
| 改选另一件连衣裙 | 更换裙款，保留原分体搭配记录 |
| 再点已穿的连衣裙 | 恢复原上装和下装，包括配色和面料 |
| 穿连衣裙时选上装 | 换上所选上装，搭配上次的下装 |
| 穿连衣裙时选下装 | 换上所选下装，搭配上次的上装 |

缺少上装或下装记录时，分别使用盘扣绣花衫和金边褶裙。上述操作保留鞋履、发型、配饰和袜面状态。上装和下装始终可选，卡片只标记当前穿着的衣物。穿搭记录在当前页面有效，刷新后回到「玉兰映翠」。

模型和贴图随网页一次载入，全部就绪后显示试衣间。每次换装由 `src/wardrobe.js` 生成唯一的生效清单，同步卸下旧衣片、装上新衣片，切换肩臂、手部和腿部遮挡。两款裙摆和内衬均双面显示。

## 材质搭配

点分类栏里的「丝袜」，在「材质搭配」中选择颜色与织法。点标题旁的「交互模式」可跳到拉伸、撕裂和旋转，点「返回材质」回到色卡。手机竖屏时向上滑动下方面板可查看滑杆。关闭面板后可用右上角的按钮重新展开。

- 选择细旦尼龙、高弹包芯丝、菱形网眼、蕾丝提花、波点薄纱、珠光闪丝、细罗纹针织、油光超薄丝或法式细竖纹。色卡会带动九张布样一起换色。布样展示固定厚度下的纹样，实际透光和反光以模型为准。
- 「纱线粗细」支持 0–120 D，按 1 D 调节。常用档位为 5D、10D、15D、20D、40D、60D、80D、100D。「弹性」改变拉伸幅度、断裂阈值和回弹速度。「丝绸光泽」控制高光强度。每种织法在当前页面分别记住弹性和光泽。
- 「恢复默认」恢复当前织法的预设弹性和光泽，并把厚度设为 20 D。勾选「只看腿部原肤」可临时隐藏袜面和抽丝，保留服装、鞋履和破损记录。取消勾选或调整材质即可恢复。
- 设置环境变量 `SAVE_ATELIER=1` 后运行 `node tests/atelier.mjs`，可生成织法对照图和桌面、手机界面截图。

## 丝袜交互

1. 打开「丝袜」，点「腿部近景」放大双腿。点靶心图标可显示抓取区，左右腿均能单独操作。金边褶裙有六个可用区域，较长的百褶裙遮挡最上方区域。换回金边褶裙可再次查看被遮住的裂口。
2. 在裙摆下到脚踝之间按住袜面向外拖动，松开后回弹。保持「拉满撕裂」开启时，拉满会留下裂口。想直接看效果，可以点左下角的「演示拉裂」。
3. 点「纵裂」「破洞」或「抽丝」进入撕裂模式，拖动袜面开裂。再拖动边缘可扩大裂口。切回「拉伸」后可以单独拉动裂口一侧。若要保留当前裂口大小，关闭「拉满撕裂」即可反复拉伸。
4. 「撤销」或 Ctrl+Z 回退一次破损，也可逐次撤销裂口连通。「复原丝袜」保留配色、厚度与视角。刷新后回到初始状态。每条腿最多保留 14 条原始裂口记录，两个裂口连通后界面按一处显示。
5. 拖动背景或按住右键旋转，滚轮、双指或加减号缩放。Shift 加拖动或双指平移。点百分比或重置视角按钮回到全身。
6. 破损后点「查看裂口」，镜头将对准最近一次破损。选择不同的丹尼数和颜色即可在同一位置比较。点「返回原视角」或按 Esc 退出。侧栏可收起，最高支持 13 倍放大。

### 纵向抽丝

选「墨黑」和 10D 或 20D，点「破洞」，在袜面拖动后松开，再点「查看裂口」。两端可以看到错落的纵丝、相邻纵丝间的短横线，以及少量横跨开口的丝束。想看更长的脱散带，可以在下一次撕裂前选「抽丝」。0D 至 40D 的长短、密度和透光程度随材质变化。60D 及以上保留厚卷边和短断丝。

切回「拉伸」并关闭「拉满撕裂」，直接抓住上端或下端的纵丝带即可试拉。抓住中间时两侧共同受力，抓向一边时附近的布边移动更多。松手可恢复到原有的破损形状。开启「拉满撕裂」后，拉满会扩大原裂口。开口中央保持空隙，少量跨过空隙的细丝无法单独抓取。

### 相邻裂口

两个并排的裂口靠近时，中间仍有布料。点「查看裂口」放大后，抓住破口之间的窄布条。进度区出现「布条拉伸」即表示已选中。只想试拉时，在「拉伸」模式关闭「拉满撕裂」，松手后可反复试拉。想将两个裂口连通时，选「撕裂」或在「拉伸」模式打开「拉满撕裂」，继续拉动至布条断开。换色或切换 D 数会保留断开状态。

网页按未拉动时的布条宽度和厚度调整受力。约 15 毫米以内且两边都已形成开口的区域可以单独拉动，低于 8 毫米时收窄和扭转更明显，低于 3 毫米时更容易断裂。仅有抽丝、尚未形成开口的部分保留横丝。以上数值是交互参数。现有网格中，拖动原裂口边缘一个网格列以内的区域会优先扩大原裂口。

## 材质与撕裂

默认是 20D 墨黑细旦尼龙。可选烟灰、珍珠白、香槟裸肤、烟熏咖、可可棕、勃艮第红、钴蓝、薄荷绿和芭比粉。不同材质会改变拉满需要的拖动距离。浅色卷边、纤维和接触阴影分别着色。色卡和 D 数可随时切换，不会清空已经撕开的部位。

| 丹尼数 | 外观 | 裂口变化 |
| --- | --- | --- |
| 0D | 隐形效果，仅轮廓有微弱暗影 | 轻拉易裂，透明微丝，卷边极细 |
| 5D | 轻薄透肤，淡丝光 | 纤窄的纺锤形开口与密集横丝 |
| 10D | 近看可见细密针织纹 | 弹性回缩，上下有较长脱散带 |
| 15D | 轻盈薄透，遮盖和反光介于 10D 与 20D 之间 | 比 10D 略难拉开，卷边稍厚，回弹稍慢 |
| 20D | 大腿与膝盖透光较明显 | 卷边加深，横丝绷紧并出现细褶 |
| 40D | 半透天鹅绒 | 短而密的跑丝，破洞较厚 |
| 60D | 略微透光，柔和哑光 | 以厚卷边和短绒丝为主 |
| 80D | 不透光，哑光色面 | 较粗弹力纤维，无纵向跑丝 |
| 100D | 厚实不透光，针织纹更强 | 强拉后留下粗厚毛边、短线头和褶皱 |
| 120D | 加厚绒面，细旦尼龙的高光更柔和 | 需要更大拉力，卷边更厚，回缩更慢 |

表中描述以细旦尼龙为基准。网眼和提花的孔隙在高 D 数下仍然可见。在 `outputs/Materials.png` 中可对比同一位置的 24 张网页实机渲染。0D 是滑杆最左端的隐形效果。参数以交互观感为目标，未经实物拉力试验标定。

## 工程结构

| 路径 | 用途 |
| --- | --- |
| outputs/Yulan.blend、outputs/Yulan-Looks.png | 单文件换装与棚拍主工程、四套造型渲染对照 |
| tools/assemble_yulan.py、tests/yulan_master.py | 合并人物、服饰、棚景并检查资产、搭配显隐和肩颈覆盖 |
| tools/yulan_motion.py、tools/motion_fit.py、tools/motion_lace.py | 生成骨架、权重、动作，修补连衣裙肩臂和裙侧 |
| tools/motion_elbow.py、tools/motion_hands.py、tools/finger_surface.py、tools/motion_phrasing.py | 生成肘部曲面、指间网格、手指权重和动作节奏 |
| tools/motion_drape.py、tools/drape_bake.mjs | 生成衣物控制点与权重，预计算动作中的布料关键帧 |
| src/garment-physics.js、src/fingers.js | 网页裙摆和袖子模拟、逐指节调节和贴腰限幅 |
| assets/motion.json、assets/yulan.rig、assets/pose-previews.json | 骨骼和动作采样、压缩权重及补面、六张动作卡片缩略图 |
| src/rig.js、src/motion.js、src/motion.css | 网页骨骼变形、播放控制和界面 |
| tests/motion_blender.py、tests/motion.mjs | 检查权重、屈肘自相交和手掌间隙，比对两端关键帧，检查连续切换、离线播放、换装、暂停和触控 |
| outputs/index.html | 可直接打开的离线网页 |
| outputs/Studio.blend | 打包了角色贴图的可编辑摄影棚，含三台相机和四个面光源 |
| outputs/Blender-Portrait.png、outputs/Blender-BehindTheScenes.png | Cycles 半身与棚景渲染图 |
| assets/studio.glb | 网页使用的摄影棚，含背景纸、灯具、支架及照明参数 |
| tools/studio.py、tests/studio.py | 创建及检查 Blender 摄影棚 |
| src/room.js | 三维棚景、镜头、灯光、景深和接触阴影 |
| assets/sunroom.webp、assets/sunroom-portrait.webp | 原衣帽间背景存档，当前网页不加载 |
| outputs/Neck-tone.png | 一字领针织衫正面、侧面和背面的肤色调整对比 |
| outputs/Clavicle.png | 一字领针织衫的锁骨与肩颈细节，同角度正面和斜侧面对比 |
| outputs/Wardrobe-tops.png | 盘扣、刺绣、下摆、肩线与袖口的精修前后对比 |
| outputs/Wardrobe-skirts-shoes.png | 双道金边、内折边与两双鞋的精修前后对比 |
| outputs/Wardrobe.blend | 可编辑的 02 试装场景，内嵌 45 张贴图，保留 01 原衣物和 02 原裙片的隐藏参考集合 |
| assets/knit.glb | 经过配准的针织衫、连续裙褶、腰带和乐福鞋，供网页与 01 角色组合使用 |
| outputs/Dress-03.glb | 单独导出的紫藤蕾丝裙，含 11 个衣物部件、两条独立肩带、领口花边和短款内衬 |
| outputs/Dress-repair.png | 同角度的肩带、领口和后背修复前后对比 |
| outputs/Dress.blend | 03 拆分与贴合工程，含肩臂、两种内衬和共享角色参考 |
| assets/dress.glb | 网页的 03 衣物、肩臂和两种裙长的内衬 |
| assets/footwear.glb、outputs/Yulan-Footwear.png | 6 厘米红底鞋、平放和抬跟两种脚形、对应袜面及 Blender 上脚效果 |
| outputs/Yulan-Heel-Comparison.png、outputs/Yulan-Heels-Fit.png | 同一机位下的跟高调整对照和 6 厘米细跟上脚四视图 |
| assets/closet-previews.json | 四张套装、九张单品和两张脱鞋状态的网页缩略图 |
| src/wardrobe.js | 分件、材质、搭配与遮挡逻辑 |
| src/closet-ui.js、wardrobe.css | 换装面板和小屏布局 |
| outputs/Weave.blend | 可编辑角色、两片独立袜面、25 张内嵌贴图、相机和灯光。在材质预览或渲染模式查看 |
| work/ClothLab.blend | 六个布样的离线模拟工程，包含固定区域、碰撞体和牵引动画。由第 1 帧顺序播放 |
| assets/Jacket.base.blend | 01 绣花衫在合并重合点后减面的衣片与刺绣参考，供重建上装使用 |
| assets/Yulan.base.blend | 从用户的 01_yulan.glb 减面、合并重合点和定向后的 25 个角色部件。可直接用来重新贴合袜面 |
| assets/form.glb | 网页的几何与贴图，米制，Y 轴向上。需配合网页材质和交互脚本 |
| assets/model.json | 左右腿周长、可操作范围、形态键、抓取区和裂口轮廓 |
| assets/cloth.rgba16f、cloth.json | 6 个区域 × 33 帧 × 33 × 33 个采样点，包含局部位移和面积比 |
| src/textiles.js | 丹尼数插值、织法预设、裂口边界的弹性松弛和回缩阻尼 |
| src/weaves.js | 生成袜面和布样共用的可平铺织纹，记录纱线覆盖率、凸纹和反光 |
| src/material-ui.js、src/atelier.css | 试衣间导航、布样、滑杆和原肤对照 |
| src/edges.js | 三维卷边、接触阴影、跨越破口的丝束、断端与抽丝带拾取 |
| src/runs.js | 沿原始袜面逐行贴合的抽丝带、纵丝与错位横丝的着色 |
| outputs/Runs.png | 20D 同视角改动对比、10D 近景和拉伸中的形变 |
| src/bridges.js | 相邻裂口的间距、卷边余量、剩余布条及断开区间 |
| outputs/Adjacent.png | 同高和错位两种裂口的修复、拉伸、连通对比 |
| src/drape.js | 在已撕裂的布面上采样 Blender 位移，限制经纬伸长，计算回弹、局部朝向和拉伸面积 |
| src/mesh.js、shaders.js | 解析角色和袜面，管理裂口两侧的独立顶点、折叠遮挡与针织材质 |
| outputs/Re-pull.png | 同一裂口横向拉伸与向上斜拉的网页对比图 |
| src/app.js、index.html、style.css | 视角、手势、状态管理及界面 |
| tools、tests | 生成、打包和离线验证脚本 |

### 编辑与重建

打开 `outputs/Wardrobe.blend` 时默认显示 02 造型。`COL_01 Shared figure` 存放公用部件，`COL_02 Knit`、`COL_02 Pleats`、`COL_02 Loafers` 分别存放衣、裙、鞋。`COL_01 Original garments` 保留了原始套装，单独的 Sash 集合用于针织衫搭配金边褶裙。标有 reference only 的 02 裙片仅用于几何参考。网页里的染色、面料参数及视角控制由脚本驱动。

在 Blender 里选择 `SM_Stocking_0` 或 `SM_Stocking_1`，到物体数据属性的形态键面板。分别调节 `Pull_01` 至 `Pull_06`、`Split`、`Opening` 或 `Ladder` 的值，完成后归零。Blender 的示例裂口位置固定。网页根据实际点击位置定位裂口，GLSL 负责透光和织纹，外观与 Blender 预览略有差异。

网页采用 Blender 离线布料采样与实时局部变形。每条腿单独沿截面贴合，袜面向上伸入裙内，向下延伸到鞋内。交互范围为可见的裙摆下方至脚踝。裙内腰部、脚背和鞋子没有独立拉裂操作。互动期间角色保持站姿。网页端将袜面纵向细分为 432 段，沿经线分离顶点，根据局部周长、拖动方向和距离计算裂口，并用弹簧阻尼近似回缩。脱散带使用与裂口两边相连的曲面，纵丝和短横丝由着色器按布料坐标绘制，跨越开口的横丝束和断端使用独立几何。毛孔由贴合腿部的程序纹理生成。织法、配色和厚度效果在网页端生成，Blender 保留基础角色和六区布样。

再次拉伸时，网页以松手后留下的裂口为基准，对抓取点周围的布面进行局部求解。裂口两侧分开运动，拉力可绕过裂口端部或通过未断的横丝传递。卷边、横丝和断端共用布边的实时位置。贴肤阴影随接触点移动，布边抬起后逐渐消失。松手时从当前形状过渡到离线回弹采样，回弹结束后恢复原有破口。折叠处优先绘制最近一层布面，以免透明表面反复叠色。这套交互采用局部约束近似，不包含全布面自碰撞和逐根纱线仿真。

相邻裂口按同一排网格共同分配宽度。每段布料先为卷边留出空间，再按正的间距分配内部顶点。贴合曲面后检查三角面方向。拉伸时限制条带宽度变化和扭转，断开后从绘图和鼠标拾取所用的索引里一起移除失效网格。未断开的上下两端保留卷边和断丝，拉力不会直接穿过断口。

已附所有网页运行资产。若需重新打包，在项目根目录执行以下命令。

```sh
npm ci
npm run build
npm test
npm run test:motion
node tests/loading.mjs
node tests/room.mjs
node tests/zoom.mjs
node tests/portrait.mjs
node tests/atelier.mjs
node tests/wardrobe.mjs
node tests/wardrobe_touch.mjs
node tests/footwear.mjs
node tests/dress.mjs
node tests/dress_edges.mjs
node tests/knit.mjs
node tests/garment_edges.mjs
node tests/neck_tone.mjs
node tests/tears.mjs
node tests/repull.mjs
node tests/adjacent.mjs
node tests/runs.mjs
node tests/materials.mjs
node tests/samples.mjs
node tools/looks.mjs
```

`node tests/zoom.mjs` 用滚轮、加减按钮和模拟双指手势在 162% 附近往返缩放，并在换装和调整窗口大小后复测。测试会检查缩放期间是否重新编译着色器、创建纹理或重建帧缓冲。默认使用本机 Chrome 的图形后端，设置环境变量 `ZOOM_SOFTWARE=1` 可用 SwiftShader 复测。

`node tests/repull.mjs` 检查破损后左右拉伸、斜拉、松手复位、多处破损和腿后接缝，验证卷边及残丝跟随布料，抬起处不留下接触阴影。设置环境变量 `REPULL_BASELINE` 为修复前的离线网页路径再运行，可重新生成 `outputs/Re-pull.png`。

`node tests/runs.mjs` 从渲染画面检查上下两端的纵丝，验证抽丝带拾取、拉伸与复位、原裂口扩大、撤销和 24 种厚度与裂口形态组合。将 `RUN_BASELINE` 设为调整前的网页路径可生成 `outputs/Runs.png`。

`node tests/atelier.mjs` 核对发钗材质、九种织法、厚度插值和手机操作。将环境变量 `SAVE_ATELIER` 设为 `1` 可重新拍摄布样和界面，同时将 `PIN_BASELINE` 指向旧网页可拍摄发钗对比图。

`node tests/adjacent.mjs` 验证双裂口和连续三个裂口的拉伸、断开、拾取和撤销，以及 8 档厚度下 800 组随机四裂口布局的静止网格朝向。设置 `BRIDGE_BASELINE` 为修复前的网页路径，可生成 `outputs/Adjacent.png`。

使用 Node.js 24 和本机 Chrome 验证。安装依赖时需要 npm 网络或缓存。测试默认读取 Windows 的 Chrome 路径，其他环境可设置环境变量 `CHROME_PATH`。测试过程在离线浏览器上下文中进行。

如需重新制作，使用 Blender 5.3 的后台模式。下面每步会重写对应生成文件，手工编辑后请先另存。使用随附的角色、衣片和布料缓存重建 01 时，直接从 `tools/model.py` 开始即可。

```sh
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/optimize.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/prepare_jacket.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/bake.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/model.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tests/blender.py -- --preview
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/assemble_yulan.py
npm run build
npm test
```

前两步只适用于本次的 25 部件原始文件 `Tripo/01_yulan.glb`。原件保留在原项目中，压缩包收录了处理好的 `assets/Yulan.base.blend` 和 `assets/Jacket.base.blend`，不需要重新生成或下载角色。若更换角色，需重新核对部件名称、朝向、鞋口位置和可操作范围。

### 分体服装精修与检查

`tools/model.py` 负责 01 角色和服装的贴合，`tools/tailoring.py` 生成 02 裙褶、腰带与袖口。两件上装分别由 `tools/jacket_edges.py` 和 `tools/knitted_edges.py` 处理。一字领的肩颈从 02 原始网格及其贴图提取锁骨起伏与前后肩肤色。`src/wardrobe.js` 按颈部半径和高度控制与 01 头部的衔接，保留下巴原有的颜色与光影。裙摆和鞋口由 `tools/skirt_edges.py` 和 `tools/shoe_edges.py` 处理，共用网格工具在 `tools/garment_mesh.py`。再次导出时请保留顶点色和用于织纹的 UV 数据。

`tests/garment_fit.py` 读取 `outputs/Wardrobe.blend`，检查四种上下装组合的腰部、左右肩线、袖口、裙摆、鞋口覆盖和手指穿模。`node tests/garment_edges.mjs` 检查离线网页的八个特写和反复换装后的颈部复位。将环境变量 `GARMENT_BASELINE` 指向精修前的网页再运行，便可生成两张同角度对比图。

`node tests/neck_tone.mjs` 检查正面下颌阴影、侧脸与下巴的亮度差，以及后颈到肩部的肤色变化。设置 `NECK_BASELINE` 为调整前的网页路径，可生成 `outputs/Neck-tone.png`。

### 重做 02 服装

`tools/fit_knit.py` 调用 `tools/knit_seams.py`，沿原网格边缘补齐一字领针织衫的左右侧缝和袖子内侧。运行 `node tests/knit.mjs` 可离线检查网页中针织衫从腰头至腋下的覆盖情况。将环境变量 `KNIT_BASELINE` 设为修复前的网页文件路径，再运行该测试即可生成同角度对比图 `outputs/Knit-repair.png`。

项目已经包含运行网页所需的全部衣片。在本地改过造型、材质或渲染代码后，可执行 `npm run build`、`node tools/thumbnails.mjs`，再执行一次 `npm run build` 将新缩略图嵌入单文件。执行 `node tools/looks.mjs` 可生成新的四套全身对比图。

如需从 Tripo 原始模型重新制作 02，使用本次的 30 个分件文件 `Tripo/02_yulan.glb`。脚本以厘米进行贴合，导出时换算为米。请保留 `outputs/Weave.blend` 作为 01 角色来源。压缩包未包含三份 Tripo 原件、临时缓存和依赖目录。

```sh
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/prepare_knit.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/fit_knit.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tests/wardrobe_blender.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tests/garment_fit.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/assemble_yulan.py
npm run build
node tools/thumbnails.mjs
npm run build
node tests/wardrobe.mjs
node tests/knit.mjs
```

### 重做 03 连衣裙

从 `Tripo/03_yulan.glb` 的 20 个分件中提取 11 个衣物部件和 3 个肩臂部件。先缝合共用边缘再减面，按材质重新分件，缓存至 `work/Dress.base.blend`。第二步按 `outputs/Weave.blend` 的人物比例贴合，添加两种内衬并分别导出服装和网页资源。保留缓存时可以直接从第二步开始。

在 `outputs/Dress.blend` 中，`COL_03 Dress` 是原款衣片，`COL_03 Shoulders and arms` 是适配肩臂。`COL_03 Short lining` 和 `COL_03 Long lining` 同时只启用其一，默认显示短款。长款的蓝色蕾丝由网页材质着色。

`tools/fit_dress.py` 调用 `tools/dress_seams.py` 重新分离衣料和肩部，清除原肩带残色并修整贴图接缝。可在材质预览中分别编辑左右肩带 `SM_Dress_Strap_L`、`SM_Dress_Strap_R` 和 24 组镂空花边组成的领口 `SM_Dress_Trim`。换色时，肩带和包边保留黑色。再次导出时请保留活动顶点颜色。

`tests/dress_blender.py` 检查肩带和花边是否封闭、是否穿进肩部、是否接触衣身。`tests/dress_edges.mjs` 在浏览器中检查紫色、月蓝和霜白配色下的肩带轮廓。将环境变量 `DRESS_BASELINE` 指向修复前的网页再运行，可重建同视角对比图。

```sh
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/prepare_dress.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tools/fit_dress.py
blender -b --factory-startup -t 8 --python-exit-code 1 --python tests/dress_blender.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/assemble_yulan.py
npm run build
node tools/thumbnails.mjs
npm run build
node tests/dress.mjs
node tests/dress_edges.mjs
```
