import DefaultTheme from 'vitepress/theme'
import { computed, h } from 'vue'
import { useData } from 'vitepress'
import './custom.css'

const MODULE_INFO = {
    core: {
        artifact: 'spring-boot-jpa-plus-core',
        zh: '已包含在 starter 中，无需单独引入',
        en: 'Included in starter, no separate dependency needed'
    },
    convert: {
        artifact: 'spring-boot-jpa-plus-convert',
        zh: '已包含在 starter 中，也可单独引入',
        en: 'Included in starter, or can be included on its own'
    },
    extension: {
        artifact: 'spring-boot-jpa-plus-extension',
        zh: '不在 starter 内，需单独引入',
        en: 'Not included in starter, add it separately',
        extra: true
    }
}

const DIR_TO_MODULE = {
    core: 'core',
    query: 'core',
    convert: 'convert',
    extension: 'extension'
}

function resolveModule(relativePath: string) {
    const normalized = relativePath.replace(/\\/g, '/')
    const isEn = normalized.startsWith('en/')
    const path = isEn ? normalized.slice(3) : normalized
    const key = DIR_TO_MODULE[path.split('/')[0]]
    if (!key) {
        return null
    }
    const info = MODULE_INFO[key]
    return {
        artifact: info.artifact,
        note: isEn ? info.en : info.zh,
        extra: Boolean(info.extra),
        isEn
    }
}

const ModuleBadge = {
    setup() {
        const { page } = useData()
        const info = computed(() => resolveModule(page.value.relativePath))
        return () => {
            const item = info.value
            if (!item) {
                return null
            }
            return h(
                'div',
                {
                    class: [
                        'module-badge',
                        { 'module-badge--extra': item.extra }
                    ]
                },
                [
                    h(
                        'span',
                        { class: 'module-badge__label' },
                        item.isEn ? 'Maven module' : '所属模块'
                    ),
                    h('code', { class: 'module-badge__artifact' }, item.artifact),
                    h('span', { class: 'module-badge__note' }, item.note),
                    h(
                        'a',
                        {
                            class: 'module-badge__link',
                            href: item.isEn
                                ? '/en/guide/modules'
                                : '/guide/modules'
                        },
                        item.isEn ? 'Modules & dependencies' : '模块与依赖'
                    )
                ]
            )
        }
    }
}

export default {
    extends: DefaultTheme,
    Layout() {
        return h(DefaultTheme.Layout, null, {
            'doc-before': () => h(ModuleBadge),
            'doc-after': () =>
                h('div', { class: 'feedback' }, [
                    '文档有误或有疑问？请到 ',
                    h(
                        'a',
                        {
                            href: 'https://github.com/neopen/spring-boot-jpa-plus/issues',
                            target: '_blank',
                            rel: 'noreferrer'
                        },
                        'GitHub Issues'
                    ),
                    ' 反馈。'
                ])
        })
    }
}
