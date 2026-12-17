# 从 0.8 迁移到 0.9

0.9.0 是 1.0 之前的最后一个功能与质量版本：完成 3 处 API 命名清理，新增逻辑删除级联，并补齐迁移说明、弃用政策与发布质量门禁。本文给出升级步骤、代码替换方式、新能力启用方式、行为变化与回滚方案。

## 前置条件

| 项 | 要求 |
| --- | --- |
| JDK | 17 及以上 |
| Spring Boot | 3.x（已在 3.2–3.5 验证） |
| JPA 实现 | Hibernate 6.x |
| 命名空间 | `jakarta.persistence.*`（不能混用 `javax.persistence.*`） |
| Maven | 3.x |

从 0.8.x（含 0.8.1）升级不需要调整框架或 JDK 版本。

## 升级步骤

### 1. 升级依赖

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-starter</artifactId>
    <version>0.9.0</version>
</dependency>
```

使用扩展组件时同步升级：

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-extension</artifactId>
    <version>0.9.0</version>
</dependency>
```

- 移除对 0.8.x 的版本锁定（`dependencyManagement` 或父 POM 中的固定版本）。
- 若单独引用了 `-core`、`-autoconfigure`、`-convert`，保持与 starter 同版本。

### 2. 替换 3 处类型变更

0.9.0 仅有 3 处不兼容变更，全部是重命名或移除：

| 项 | 0.8.x | 0.9.0 | 处理方式 |
| --- | --- | --- | --- |
| 转换接口 | `BaseVoCommom<T, V>` | `VoConverter<T, V>` | 替换类型名，包路径不变 |
| 转换方法 | `setCommonVo(T entity)` | `convert(T entity)` | 重写 `baseVo` 的返回类型；直接调用转换函数处一并改名 |
| 查询条件值类 | `query.QueryCondition` | `query.QueryCriterion` | 替换 `import` 与变量、参数类型 |
| 缓存类 | `extension.cache.MyLruCache` | 已移除 | 替换为同包 `LRUCache` |

转换服务代码替换示例：

```java
// 0.8.x
public class OrderVoService implements BaseVoService<Order, OrderVo> {

    @Override
    public <S extends OrderVo> BaseVoCommom<Order, S> baseVo(Order entity) {
        return t -> toVo(t);
    }
}

// 0.9.0
public class OrderVoService implements BaseVoService<Order, OrderVo> {

    @Override
    public <S extends OrderVo> VoConverter<Order, S> baseVo(Order entity) {
        return t -> toVo(t);
    }
}
```

注意事项：

- `@QueryCondition` 注解名与所在包（`io.github.neopen.core.persistence.condition`）保持不变，只重命名 `query` 包下的同名值类；使用通配导入 `io.github.neopen.core.persistence.query.*` 时不再与注解名冲突。
- 只调用 `BaseVoService#parseVo(...)`、`QueryWrapper` 链式方法或 `@QueryCondition` 注解的代码无需改动。
- `MyLruCache` 在 0.8.x 中已标注为内部实现，直接替换为 `LRUCache` 即可。
- 除上述 3 处外，其他公开 API、SQL 行为与默认值保持不变。

### 3. 检查配置项

0.9.0 未新增、删除或重命名配置项，0.8.x 的 `neopen.jpa.*`、`neopen.extension.*` 与数据源作用域配置继续生效，一般无需调整。升级后建议核对：

- 逻辑删除开关：`neopen.jpa.logic-delete.enabled`
- 数据源作用域：`neopen.jpa.scopes.<name>.logic-delete-enabled`
- 批量、审计、加密、租户、数据权限与上下文传播配置保持不变

完整列表见[配置参考](/reference/configuration)。

### 4. 启动并回归

1. 启动应用，确认没有 `ClassNotFoundException` / `NoSuchMethodError`，重点检查 `BaseVoCommom`、`query.QueryCondition` 与 `MyLruCache` 引用是否已清理。
2. 打开 SQL 日志，对比升级前后的查询语句：0.8.x 已使用的逻辑删除、条件组、`Specification`、`HqlWrapper`、`SqlWrapper` 行为保持一致。
3. 运行转换相关单元测试与核心业务流程，确认返回结果未变化。

### 5. 按需启用新能力

新能力默认不生效，不添加注解时行为与 0.8.x 一致：

| 能力 | 启用方式 | 文档 |
| --- | --- | --- |
| 级联逻辑删除 | 在父实体的 `@OneToMany(mappedBy = ...)` 或 `@OneToOne(mappedBy = ...)` 字段上标注 `@LogicDeleteCascade` | [逻辑删除](/core/logic-delete) |

示例工程新增 `/feature/cascade` 接口演示该能力，见[示例项目](/examples)。

## 行为与注意事项

### 级联逻辑删除

- 仅支持 `@OneToMany(mappedBy = ...)` / `@OneToOne(mappedBy = ...)` 反向关联（子表持有外键），子实体必须标注 `@LogicDelete`；不支持 `@ManyToMany` 与 `@ManyToOne` 方向的级联。
- 触发入口为 `LogicDeletes#deleteById`、`deleteAllById`、`deleteAll` 以及委托这些方法的 `JpaPlusSpecExecutor` 删除方法；恢复方法与物理删除不触发级联。
- 级联使用 JPQL 批量更新，不触发实体生命周期回调，不追加租户与数据权限条件，需要调用方处于事务内。
- 返回值只统计当前实体受影响的行数；已删除的子记录会被跳过；多级关联按主键去重，循环引用不会重复处理。
- 恢复父实体不会自动恢复被级联删除的子记录，需要时对子实体单独恢复。
- 声明不合法（缺少关联注解、`mappedBy`、无法解析子实体类型或子实体未标注 `@LogicDelete`）时，首次触发级联会抛出 `IllegalArgumentException`。

完整说明见[逻辑删除](/core/logic-delete)。

## 验证清单

- [ ] 依赖树中只有 0.9.0 一个版本（`mvn dependency:tree | findstr jpa-plus`）
- [ ] 全局搜索 `BaseVoCommom`、`query.QueryCondition`、`MyLruCache` 已无残留
- [ ] 应用启动无自动配置报错
- [ ] 核心查询 SQL 与升级前一致
- [ ] 使用逻辑删除级联的实体验证父子记录均被标记删除，恢复父实体后子记录仍为已删除
- [ ] 启用的新能力按文档逐项冒烟

## 回滚

- 将 starter / extension 版本降回 0.8.x（0.8.1 或 0.8.0）即可恢复原行为。
- 若代码已改用 `VoConverter`、`QueryCriterion` 或 `@LogicDeleteCascade`，回滚前必须一并改回，否则会因类或注解不存在而启动失败。
- 0.9.0 未改变表结构；使用过级联逻辑删除后回滚，级联只会停止生效，已经标记删除的数据保持不变，需要时手动恢复子记录。

## 常见问题

**编译报找不到 `BaseVoCommom`？**

已重命名为同包下的 `VoConverter`，方法 `setCommonVo` 同步重命名为 `convert`，见上文替换对照表。

**升级后查询结果变少了？**

0.9.0 未改变查询过滤与数据权限语义。请核对是否误加了 `@LogicDeleteCascade`（该注解只影响写侧删除，不影响查询），或替换类型时漏改导入导致走了其他条件分支。

**级联删除没有生效？**

依次检查：父实体字段是否同时标注关联注解与 `mappedBy`、`mappedBy` 字段是否存在于子实体、子实体是否标注 `@LogicDelete`。另外，通过 `JpaRepository#deleteById` 或 `AbstractJpaPlusDao` 执行的物理删除不会触发级联。
