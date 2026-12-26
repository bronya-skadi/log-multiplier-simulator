# Logarithmic Multiplier Error Simulator

**[Open the simulator](https://bronya-skadi.github.io/log-multiplier-simulator/en.html)** · **[打开中文版](https://bronya-skadi.github.io/log-multiplier-simulator/)**

An interactive, bit-accurate simulator for comparing published approximate logarithmic multipliers. It shows error metrics, heatmaps, error distributions and step-by-step calculations. Each version is one HTML file that runs in the browser and works offline.

## Methods

| Method | Source |
| --- | --- |
| Mitchell | Mitchell, IRE Trans. Electronic Computers, 1962 |
| ALM-LOA, ALM-MAA3, ALM-SOA | Liu et al., IEEE TCAS-I, 2018 |
| ILM (exact adder) | Ansari et al., DATE 2019 |
| MBM | Saadat et al., IEEE TCAD, 2018 |
| REALM | Saadat et al., DATE 2020 |
| ALM-TA, HEALM-TA-S | Yu et al., ASP-DAC 2022 |

Bit widths of 8 and 10 are computed exhaustively. 12 and 16 bits use about one million random inputs with a fixed seed.

## Accuracy

The page has a "Comparison with published data" section that recomputes 158 published values in your browser and shows both numbers.

Known limits:

- REALM and MBM match the published results only at 16 bits. 8-bit REALM does not match the figures in the HEALM paper.
- The MBM correction constant is 5/64, chosen because it reproduces the 16-bit MBM errors listed in the REALM paper. The original MBM paper was not consulted.

## Build

Edit the files in `src`, then run the following with Node.js. No packages are needed.

```
node src/build.cjs    # writes index.html (Chinese) and en.html (English)
node src/verify.cjs   # prints the comparison with the papers
```

`verify.cjs` marks every value outside its tolerance with `*`, including the known 8-bit REALM differences.

## Disclaimer

This tool is for study and research only. The methods were independently reimplemented from published papers. This is not the authors' official code and has not been reviewed or endorsed by them. Results are provided as is, without any guarantee, and may differ from the original papers. Check them yourself before using them in a paper or a design, and cite the original papers when citing a method.

## License

The code is released under the [MIT License](LICENSE). The disclaimer above describes the intended purpose and does not restrict the license. The methods and published data belong to their respective authors and papers.

---

# 对数乘法器误差模拟器

对比已发表的近似对数乘法器，可以查看误差指标、热力图、误差分布和逐步计算过程，按位精确模拟。中英文版各是一个 HTML 文件，在浏览器里运行，下载后不联网也能用。

收录的方法和出处见上表。8 位和 10 位是穷举结果，12 位和 16 位用固定种子抽样约 100 万组输入。

**已知限制**

- REALM 和 MBM 只有 16 位结果与论文一致，8 位 REALM 与 HEALM 论文中的数据不一致。
- MBM 的补偿常数取 5/64，因为它能复现 REALM 论文所列的 MBM 16 位误差，没有核对过 MBM 原文。

**免责声明**

本工具仅供学习和研究参考。各方法根据公开发表的论文独立重新实现，不是原作者的官方代码，也未经原作者审核或认可。结果按现状提供，不作任何保证，可能与原论文不同。用于论文或设计前请自行核对，引用方法时请引用原论文。

**开源协议**

代码采用 [MIT 协议](LICENSE)。上面的免责声明只说明用途，不限制协议给予的权利。各方法和已发表的数据归原作者和原论文所有。
