import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  createInitialStageBlueprints,
  DEFAULT_CONFIG,
  DEV_SKILLS_META,
} from '../data/stageBlueprints';
import {
  addCustomSubfolder,
  addRootFolderToStage,
  moveTreeNodeInLevel,
  resolveDevMode,
  toggleTreeNodeChecked,
} from '../engine/treeEngine';
import { buildArtifactBundle } from '../engine/templateRenderer';
import {
  buildAgentOpeningPrompt,
  buildFallbackShellScript,
  buildZipBlob,
} from '../engine/zipExporter';

describe('V2 Pure Skeleton Engine, Dual-Mode Skills & Flat-Root ZIP', () => {
  it('auto-selects linked mode (7 skills) for 02+03 and full mode (13 skills) for standalone 03 with manual override', () => {
    expect(resolveDevMode(['02', '03'], false, 'full')).toBe('linked');
    expect(resolveDevMode(['03'], false, 'linked')).toBe('full');
    expect(resolveDevMode(['03'], true, 'linked')).toBe('linked');

    const bp = createInitialStageBlueprints();
    const linkedBundle = buildArtifactBundle(
      { ...DEFAULT_CONFIG, selectedStages: ['02', '03'], devMode: 'linked' },
      bp
    );
    expect(linkedBundle.effectiveDevMode).toBe('linked');
    expect(linkedBundle.activeSkills).toHaveLength(7);
    expect(linkedBundle.activeSkills.some((s) => s.name === 'classify-project-data')).toBe(true);

    const fullBundle = buildArtifactBundle(
      { ...DEFAULT_CONFIG, selectedStages: ['03'], devMode: 'full', devModeOverride: false },
      bp
    );
    expect(fullBundle.effectiveDevMode).toBe('full');
    expect(fullBundle.activeSkills).toHaveLength(13);
    expect(fullBundle.activeSkills.some((s) => s.name === 'classify-project-data')).toBe(true);
    expect(DEV_SKILLS_META.every((s) => s.shortDesc.length > 0)).toBe(true);
  });

  it('contains ZERO pre-baked business documents in 02 or 03 Raw, while preserving empty Level 2 folders via .gitkeep and auto-generating README.md for Level 3+ folders', () => {
    const bp = createInitialStageBlueprints();
    const withSubfolder = addCustomSubfolder(bp['02'].nodes, '02-prd', {
      nameZh: '采购模块',
      nameEn: 'purchase',
      description: '采购相关需求',
    });
    const withNewRoot = addRootFolderToStage(withSubfolder, '02', {
      nameZh: '评审纪要',
      nameEn: 'reviews',
      description: '方案评审记录',
    });

    const bundle = buildArtifactBundle(DEFAULT_CONFIG, {
      ...bp,
      '02': { ...bp['02'], nodes: withNewRoot },
    });

    // Universal 00-08 context templates exist in 02/1-context with zero case-specific leakage
    const contextIndex =
      bundle.fileMap['02-product-design-产品设计阶段/1-context-业务上下文/00-背景信息索引.md'];
    expect(contextIndex).toBeDefined();
    expect(
      bundle.fileMap['02-product-design-产品设计阶段/1-context-业务上下文/08-术语与口径字典.md']
    ).toBeDefined();
    for (const file of bundle.files.filter((f) => f.path.includes('1-context-业务上下文/'))) {
      expect(file.content).not.toContain('强盛科技');
      expect(file.content).not.toContain('华强北');
      expect(file.content).not.toContain('林强');
      expect(file.content).not.toContain('进销存');
    }

    // Individual 00-08 context template toggling excludes unchecked files & updates 00 index
    const toggledCtxNodes = toggleTreeNodeChecked(bp['02'].nodes, '02-ctx-03');
    const partialCtxBundle = buildArtifactBundle(DEFAULT_CONFIG, {
      ...bp,
      '02': { ...bp['02'], nodes: toggledCtxNodes },
    });
    expect(
      partialCtxBundle.fileMap['02-product-design-产品设计阶段/1-context-业务上下文/03-上下游与系统边界.md']
    ).toBeUndefined();
    expect(
      partialCtxBundle.fileMap['02-product-design-产品设计阶段/1-context-业务上下文/00-背景信息索引.md'].content
    ).not.toContain('03-上下游与系统边界.md');
    expect(
      partialCtxBundle.fileMap['02-product-design-产品设计阶段/1-context-业务上下文/08-术语与口径字典.md']
    ).toBeDefined();

    // 8 output templates exist in 02/2-template with zero course-mention strings and individual toggling
    const outputTplFiles = bundle.files.filter((f) => f.path.includes('2-template-输出模板/'));
    expect(outputTplFiles).toHaveLength(8);
    for (const file of outputTplFiles) {
      expect(file.content).not.toContain('训练营');
      expect(file.content).not.toContain('全流程预览课');
    }
    const toggledOutputNodes = toggleTreeNodeChecked(bp['02'].nodes, '02-tpl-02');
    const partialOutputBundle = buildArtifactBundle(DEFAULT_CONFIG, {
      ...bp,
      '02': { ...bp['02'], nodes: toggledOutputNodes },
    });
    expect(
      partialOutputBundle.fileMap['02-product-design-产品设计阶段/2-template-输出模板/PRD模板-主数据.md']
    ).toBeUndefined();

    // 7 prompt templates exist in 02/3-prompt with individual toggling
    const promptTplFiles = bundle.files.filter((f) => f.path.includes('3-prompt-常用提示词/'));
    expect(promptTplFiles).toHaveLength(7);
    expect(
      bundle.fileMap['02-product-design-产品设计阶段/3-prompt-常用提示词/05-并行生成多模块PRD套件.md']
    ).toBeDefined();
    const toggledPromptNodes = toggleTreeNodeChecked(bp['02'].nodes, '02-prm-07');
    const partialPromptBundle = buildArtifactBundle(DEFAULT_CONFIG, {
      ...bp,
      '02': { ...bp['02'], nodes: toggledPromptNodes },
    });
    expect(
      partialPromptBundle.fileMap['02-product-design-产品设计阶段/3-prompt-常用提示词/08-快捷查询提示词模板.md']
    ).toBeUndefined();

    // No pre-baked handoffs in 03 Raw, and empty Level 2 folders have .gitkeep, NOT README.md
    expect(bundle.files.some((f) => f.path.includes('HANDOFF.md'))).toBe(false);
    expect(
      bundle.fileMap['02-product-design-产品设计阶段/5-prototypes-前端原型/.gitkeep']
    ).toBeDefined();
    expect(
      bundle.fileMap['02-product-design-产品设计阶段/5-prototypes-前端原型/README.md']
    ).toBeUndefined();
    expect(
      bundle.fileMap['03-product-dev-产品开发阶段/Raw/.gitkeep']
    ).toBeDefined();

    // User-added Level 3 folder gets automatic README.md
    expect(
      bundle.fileMap['02-product-design-产品设计阶段/4-prd-需求文档/1-purchase-采购模块/README.md']
    ).toBeDefined();

    // User-added Level 2 folder gets next sequential number 8-
    expect(
      bundle.fileMap['02-product-design-产品设计阶段/8-reviews-评审纪要/.gitkeep']
    ).toBeDefined();
  });

  it('formats zh/en/bilingual names and renumbers siblings dynamically from 1- on toggle or reorder', () => {
    const bp = createInitialStageBlueprints();
    const toggled = toggleTreeNodeChecked(bp['02'].nodes, '02-template');
    const moved = moveTreeNodeInLevel(toggled, '02-prompt', 'up');

    const bundle = buildArtifactBundle(DEFAULT_CONFIG, {
      ...bp,
      '02': { ...bp['02'], nodes: moved },
    });
    const s02 = bundle.stageTrees.find((s) => s.stageId === '02')!;
    const activeFolders = s02.children
      .filter((c) => c.kind === 'folder' && c.checked)
      .map((c) => c.displayName);
    expect(activeFolders[0]).toBe('1-context-业务上下文');
    expect(activeFolders[1]).toBe('2-prompt-常用提示词');
    expect(activeFolders[2]).toBe('3-prd-需求文档');

    // Stage 03 engineering folders stay unnumbered in Chinese mode
    const zhBundle = buildArtifactBundle({ ...DEFAULT_CONFIG, language: 'zh' }, bp);
    const s03 = zhBundle.stageTrees.find((s) => s.stageId === '03')!;
    expect(s03.displayName).toBe('03-产品开发阶段');
    expect(s03.children.map((c) => c.displayName)).toContain('Raw');
    expect(s03.children.map((c) => c.displayName)).toContain('.agents');
  });

  it('builds flat-root ZIP with build-fde-project automation guidance and zero legacy brand strings or 三层六步 jargon', async () => {
    const bp = createInitialStageBlueprints();
    const bundle = buildArtifactBundle(DEFAULT_CONFIG, bp);

    for (const file of bundle.files) {
      expect(file.content).not.toContain('@FUF 独家研发');
      expect(file.content).not.toContain('skyforge/credentials.yaml');
      expect(file.content).not.toContain('/Users/muyu/MuYuKnowledge');
      if (file.category === 'bootstrap' || file.category === 'agent-config') {
        expect(file.content).not.toContain('三层六步');
      }
    }

    const zipBlob = await buildZipBlob(bundle);
    const loadedZip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    const paths = Object.keys(loadedZip.files);
    expect(paths).toContain('项目启动.md');
    expect(paths).not.toContain('.gitignore');
    expect(paths).toContain('02-product-design-产品设计阶段/AGENTS.md');
    expect(paths).toContain('02-product-design-产品设计阶段/.gitignore');
    expect(paths).toContain('02-product-design-产品设计阶段/.agents/rules/coding-discipline.md');
    expect(paths).toContain(
      '02-product-design-产品设计阶段/1-context-业务上下文/00-背景信息索引.md'
    );
    expect(paths).toContain('03-product-dev-产品开发阶段/AGENTS.md');
    expect(paths).toContain('03-product-dev-产品开发阶段/.gitignore');
    expect(paths).toContain('03-product-dev-产品开发阶段/.agents/rules/coding-discipline.md');
    expect(paths).toContain(
      '03-product-dev-产品开发阶段/.agents/skills/build-fde-project/scripts/init_project.py'
    );
    expect(paths).toContain(
      '03-product-dev-产品开发阶段/.agents/skills/classify-project-data/SKILL.md'
    );

    const codingRule = await loadedZip
      .file('03-product-dev-产品开发阶段/.agents/rules/coding-discipline.md')!
      .async('string');
    expect(codingRule).toContain('# Coding Discipline（编码纪律）');
    expect(codingRule).toContain('trigger: model_decision');

    const gitignore02 = await loadedZip
      .file('02-product-design-产品设计阶段/.gitignore')!
      .async('string');
    expect(gitignore02).toContain('.DS_Store');
    expect(gitignore02).toContain('.env');
    expect(gitignore02).toContain('node_modules/');
    expect(gitignore02).toContain('__pycache__/');

    const bootstrap = await loadedZip.file('项目启动.md')!.async('string');
    expect(bootstrap).toContain('build-fde-project');
    expect(bootstrap).toContain('删除本文件');

    const agents02 = await loadedZip
      .file('02-product-design-产品设计阶段/AGENTS.md')!
      .async('string');
    expect(agents02).toContain('按需生成子目录索引');
    expect(agents02).toContain('.gitkeep');

    const prompt = buildAgentOpeningPrompt(bundle);
    expect(prompt).toContain('项目启动.md');
    expect(prompt).toContain('删除');
    expect(prompt).not.toContain('外层的');
    expect(buildFallbackShellScript(bundle)).toContain('#!/usr/bin/env bash');
  });

  it('includes Chinese 00-08 context templates and .agents/rules/coding-discipline.md across all 6 combinations (zh/en/bilingual x antigravity/generic)', () => {
    const bp = createInitialStageBlueprints();
    const expectedStage02: Record<
      'zh' | 'en' | 'bilingual',
      { stage: string; ctx: string; tpl: string; prm: string }
    > = {
      zh: { stage: '02-产品设计阶段', ctx: '1-业务上下文', tpl: '2-输出模板', prm: '3-常用提示词' },
      en: { stage: '02-product-design', ctx: '1-context', tpl: '2-template', prm: '3-prompt' },
      bilingual: {
        stage: '02-product-design-产品设计阶段',
        ctx: '1-context-业务上下文',
        tpl: '2-template-输出模板',
        prm: '3-prompt-常用提示词',
      },
    };
    const expectedStage03: Record<'zh' | 'en' | 'bilingual', string> = {
      zh: '03-产品开发阶段',
      en: '03-product-dev',
      bilingual: '03-product-dev-产品开发阶段',
    };

    for (const language of ['zh', 'en', 'bilingual'] as const) {
      for (const primaryAgent of ['antigravity', 'generic'] as const) {
        const b = buildArtifactBundle({ ...DEFAULT_CONFIG, language, primaryAgent }, bp);
        const s02 = expectedStage02[language];
        const s03 = expectedStage03[language];

        // All 9 Chinese 00-08 templates, 8 output templates, and 7 prompt templates present regardless of language or agent
        const ctxFiles = b.files.filter((f) => f.path.startsWith(`${s02.stage}/${s02.ctx}/`));
        expect(ctxFiles).toHaveLength(9);
        expect(b.fileMap[`${s02.stage}/${s02.ctx}/00-背景信息索引.md`]).toBeDefined();
        expect(b.fileMap[`${s02.stage}/${s02.ctx}/08-术语与口径字典.md`]).toBeDefined();

        const tplFiles = b.files.filter((f) => f.path.startsWith(`${s02.stage}/${s02.tpl}/`));
        expect(tplFiles).toHaveLength(8);
        expect(b.fileMap[`${s02.stage}/${s02.tpl}/业务单据PRD模板.md`]).toBeDefined();
        expect(b.fileMap[`${s02.stage}/${s02.tpl}/字段清单模板.md`]).toBeDefined();

        const prmFiles = b.files.filter((f) => f.path.startsWith(`${s02.stage}/${s02.prm}/`));
        expect(prmFiles).toHaveLength(7);
        expect(b.fileMap[`${s02.stage}/${s02.prm}/01-填充context-业务场景.md`]).toBeDefined();
        expect(b.fileMap[`${s02.stage}/${s02.prm}/08-快捷查询提示词模板.md`]).toBeDefined();

        // Shared rules including coding-discipline.md present for BOTH Antigravity & Generic Agent
        expect(b.fileMap[`${s02.stage}/.agents/rules/workspace-rules.md`]).toBeDefined();
        expect(b.fileMap[`${s02.stage}/.agents/rules/coding-discipline.md`]).toBeDefined();
        expect(b.fileMap[`${s03}/.agents/rules/engineering-principles.md`]).toBeDefined();
        expect(b.fileMap[`${s03}/.agents/rules/coding-discipline.md`]).toBeDefined();

        // .antigravityignore is Antigravity-only
        if (primaryAgent === 'antigravity') {
          expect(b.fileMap[`${s02.stage}/.antigravityignore`]).toBeDefined();
          expect(b.fileMap[`${s03}/.antigravityignore`]).toBeDefined();
        } else {
          expect(b.fileMap[`${s02.stage}/.antigravityignore`]).toBeUndefined();
          expect(b.fileMap[`${s03}/.antigravityignore`]).toBeUndefined();
        }
      }
    }
  });
});
