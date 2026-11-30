# OpenDRIVE Atlas 模块与文档索引

基准：2026-11-16 当前工作树。主说明见 [项目全景解析](project-analysis.md)，完整引用字段见 [JSON 清单](project-inventory-2026-11-16.json)。

本索引覆盖自有代码和现有专题文档，不展开第三方库、二进制模型、地图和生成素材。导出符号由词法扫描提取，仅用于定位，不代表完整公共 API。物理行较短不等于实现简单。

## 领域计算与格式契约

共 131 个文件。

| 文件 | 物理行 | 导出符号／定位信息 |
| --- | ---: | --- |
| [src/domain/actor-locomotion.js](../src/domain/actor-locomotion.js) | 16 | `createActorLocomotion` |
| [src/domain/actor-model-scale.js](../src/domain/actor-model-scale.js) | 15 | `actorModelScale` |
| [src/domain/archive-record-stamp.js](../src/domain/archive-record-stamp.js) | 2 | `archiveRecordStamp` |
| [src/domain/atlas-project-codec.js](../src/domain/atlas-project-codec.js) | 40 | `PROJECT_FORMAT`、`encodeProjectValue`、`decodeProjectValue`、`projectBlobReferences` |
| [src/domain/automatic-classification.js](../src/domain/automatic-classification.js) | 12 | `automaticClassMatches` |
| [src/domain/automatic-feasibility.js](../src/domain/automatic-feasibility.js) | 72 | `automaticFeasibility` |
| [src/domain/automatic-generalization.js](../src/domain/automatic-generalization.js) | 32 | `AUTOMATIC_MODEL`、`AUTOMATIC_PRIORITY`、`exclusiveAutomaticKind`、`validateAutomaticSettings`、`automaticProgress`、`automaticSamplingKind`、`automaticSemanticConfiguration`、`stableAutomaticJSON` |
| [src/domain/automatic-lhs.js](../src/domain/automatic-lhs.js) | 33 | `automaticRandom`、`latinHypercubeProposals`、`haltonProposals` |
| [src/domain/automatic-project-snapshot.js](../src/domain/automatic-project-snapshot.js) | 8 | `normalizeAutomaticProjectSnapshot` |
| [src/domain/automatic-sampling.js](../src/domain/automatic-sampling.js) | 172 | `automaticCoverageState`、`generateAutomaticSample`、`automaticCoverageProofs` |
| [src/domain/connection-geometry.js](../src/domain/connection-geometry.js) | 19 | `blend`、`connectorGeometry` |
| [src/domain/driving-automation.js](../src/domain/driving-automation.js) | 10 | `AUTOMATION_LEVELS`、`automationLevel`、`automationLevelLabel`、`validateAutomationLevel` |
| [src/domain/functional-capability-campaign.js](../src/domain/functional-capability-campaign.js) | 28 | `CAPABILITY_CAMPAIGN_ID`、`CAPABILITY_MINIMUMS`、`capabilityCampaignPlan`、`capabilityGenerationTargets`、`capabilityQuotaStatus` |
| [src/domain/functional-catalogues.js](../src/domain/functional-catalogues.js) | 5 | `currentFunctionalCatalogue`、`compatibleFunctionalCatalogue`、`legacyFunctionalCatalogue` |
| [src/domain/functional-framework.js](../src/domain/functional-framework.js) | 23 | `productUnitEvidence`、`validateTemplateFunctionalRelations`、`templateRelationCounts` |
| [src/domain/functional-reference-motion.js](../src/domain/functional-reference-motion.js) | 24 | `referencePose`、`referenceHeadingErrors` |
| [src/domain/functional-template-review.js](../src/domain/functional-template-review.js) | 50 | `reviewFunctionalReference` |
| [src/domain/furniture-assets.js](../src/domain/furniture-assets.js) | 45 | `furnitureAssetKind`、`furnitureAssetPlacements` |
| [src/domain/furniture-ground.js](../src/domain/furniture-ground.js) | 32 | `createSurfaceSampler`、`nearestReference` |
| [src/domain/geometry.js](../src/domain/geometry.js) | 75 | `evaluateSegment`、`pointOnRoad` |
| [src/domain/gis-alignment.js](../src/domain/gis-alignment.js) | 10 | `transformPoint`、`alignmentResiduals`、`solveAlignment` |
| [src/domain/gis-catalog.js](../src/domain/gis-catalog.js) | 16 | `datasets`、`catalogEndpoint`、`catalogQuery`、`assetURL`、`catalogItems` |
| [src/domain/gis-display.js](../src/domain/gis-display.js) | 9 | `buildingModelPlacement` |
| [src/domain/gis-features.js](../src/domain/gis-features.js) | 26 | `projectFeatureCollection`、`featurePlacements` |
| [src/domain/gis-regions.js](../src/domain/gis-regions.js) | 11 | `mergeGISRegions`、`gisRegionKey` |
| [src/domain/gis-tiles.js](../src/domain/gis-tiles.js) | 8 | `tileCoordinate`、`tileLonLat`、`tileCoverage`、`tileURL` |
| [src/domain/gis.js](../src/domain/gis.js) | 77 | `createMapProjection`、`buildingHeight`、`osmToGeoJSON`、`projectBuildings` |
| [src/domain/junction-traffic-placement.js](../src/domain/junction-traffic-placement.js) | 45 | `placeJunctionTraffic` |
| [src/domain/junction-traffic.js](../src/domain/junction-traffic.js) | 109 | `readTrafficMetadata`、`readJunctionTraffic`、`patchJunctionTraffic` |
| [src/domain/lane-arrows.js](../src/domain/lane-arrows.js) | 14 | `laneArrowDirections`、`appendLaneArrow` |
| [src/domain/lane-location.js](../src/domain/lane-location.js) | 7 | `laneLocations` |
| [src/domain/map-geolocation.js](../src/domain/map-geolocation.js) | 51 | `normalizeGeoreference`、`readMapGeolocation`、`mapGeolocation`、`relocateMap` |
| [src/domain/osm-import.js](../src/domain/osm-import.js) | 77 | `convertOsmXml` |
| [src/domain/osm-junctions.js](../src/domain/osm-junctions.js) | 92 | `buildOsmJunctions` |
| [src/domain/osm-lanes.js](../src/domain/osm-lanes.js) | 45 | `defaultLaneWidth`、`laneLayout`、`laneIds`、`laneOffset`、`laneCenter` |
| [src/domain/road-furniture.js](../src/domain/road-furniture.js) | 80 | `furnitureKind`、`furnitureOmission`、`outlineFurniture`、`dimension`、`repeatFurniture` |
| [src/domain/road-mark-presets.js](../src/domain/road-mark-presets.js) | 10 | `markOptions`、`markAttributes`、`markPreset`、`markStripes`、`markIntervals` |
| [src/domain/road-rule-execution.js](../src/domain/road-rule-execution.js) | 196 | `evaluateRuleExecution` |
| [src/domain/road-surface-coverage.js](../src/domain/road-surface-coverage.js) | 36 | `createRoadSurfaceCoverage` |
| [src/domain/route-shape-edit.js](../src/domain/route-shape-edit.js) | 280 | `sampleRouteControls`、`applyRouteControls`、`finalizeRouteSurface` |
| [src/domain/route-speed.js](../src/domain/route-speed.js) | 48 | `isSpeedCancellation`、`speedKmh`、`routeSpeedAt`、`createRouteSpeedProfile`、`sampleRouteSpeedProfile` |
| [src/domain/route-vehicle.js](../src/domain/route-vehicle.js) | 33 | `wheelSupportPlane`、`followBlend`、`wheelSteering`、`routeCurvature`、`createStopProfile`、`sampleStopProfile` |
| [src/domain/scenario-action-edit.js](../src/domain/scenario-action-edit.js) | 167 | `inspectScenarioActions`、`applyScenarioActionEdit` |
| [src/domain/scenario-adapt.js](../src/domain/scenario-adapt.js) | 47 | `adaptScenario`、`sampleScenario` |
| [src/domain/scenario-analysis-units.js](../src/domain/scenario-analysis-units.js) | 7 | `canonicalAnalysisUnit` |
| [src/domain/scenario-archive-recovery.js](../src/domain/scenario-archive-recovery.js) | 24 | `DEFAULT_ARCHIVE_RISK`、`archiveNeedsWork`、`validArchiveRisk`、`archiveRisk`、`archiveBatchKey`、`resolveArchiveRisk`、`recoveredScenarioAsset` |
| [src/domain/scenario-asset-summary.js](../src/domain/scenario-asset-summary.js) | 5 | `summarizeScenarioAssets` |
| [src/domain/scenario-asset-timeline.js](../src/domain/scenario-asset-timeline.js) | 40 | `SCENARIO_SERIES`、`observeScenarioTimeline`、`buildScenarioAccumulation` |
| [src/domain/scenario-batch-summary.js](../src/domain/scenario-batch-summary.js) | 2 | `summarizeScenarioBatches` |
| [src/domain/scenario-braking-comparison.js](../src/domain/scenario-braking-comparison.js) | 69 | `BRAKING_COMPARISON_MODEL`、`COMPARISON_DECELERATION`、`BRAKING_REFERENCE_LEAD`、`classifyBrakingTrial`、`brakingReferenceOutcome` |
| [src/domain/scenario-control-selection.js](../src/domain/scenario-control-selection.js) | 13 | `selectScenarioControl` |
| [src/domain/scenario-curve-preview.js](../src/domain/scenario-curve-preview.js) | 60 | `scenarioCurvePreviews`、`sampleScenarioCurve` |
| [src/domain/scenario-dependencies.js](../src/domain/scenario-dependencies.js) | 69 | `resolveScenarioDependencies` |
| [src/domain/scenario-diagnostic-roads.js](../src/domain/scenario-diagnostic-roads.js) | 32 | `projectDiagnosticRoads`、`readDiagnosticRoads` |
| [src/domain/scenario-dimension-evidence.js](../src/domain/scenario-dimension-evidence.js) | 93 | `attachDimensionUnits`、`attachDimensionEvidence` |
| [src/domain/scenario-display-units.js](../src/domain/scenario-display-units.js) | 13 | `isSpeedDimension`、`displayUnit`、`displayValue`、`nativeValue`、`unitText`、`empiricalText`、`actionDisplayDimension` |
| [src/domain/scenario-execution-evidence.js](../src/domain/scenario-execution-evidence.js) | 32 | `scenarioExecutionPreflight`、`scenarioExecutionState` |
| [src/domain/scenario-export.js](../src/domain/scenario-export.js) | 34 | `exportAdaptedScenario`、`simplifyTimedStates` |
| [src/domain/scenario-functional-suggestions.js](../src/domain/scenario-functional-suggestions.js) | 39 | `suggestScenarioFunctions` |
| [src/domain/scenario-generalization-admission.js](../src/domain/scenario-generalization-admission.js) | 95 | `evaluateGeneralizationAdmission` |
| [src/domain/scenario-generalization-analysis.js](../src/domain/scenario-generalization-analysis.js) | 184 | `prepareGeneralizationAnalysis`、`analyzeGeneralization`、`analyzePreparedGeneralization`、`createGeneralizationAnalysisSession` |
| [src/domain/scenario-generalization-budget.js](../src/domain/scenario-generalization-budget.js) | 33 | `MAX_GENERALIZATION_ENTRIES`、`MAX_GENERALIZATION_ATTEMPTS`、`GENERALIZATION_XML_BYTES`、`generalizationCountIssue`、`estimateGeneralizationBudget`、`runGeneralizationPool` |
| [src/domain/scenario-generalization-package.js](../src/domain/scenario-generalization-package.js) | 72 | `buildGeneralizationPackage` |
| [src/domain/scenario-generalization-review.js](../src/domain/scenario-generalization-review.js) | 28 | `generalizationReviewBlock`、`createGeneralizationReview`、`hasCurrentGeneralizationReview` |
| [src/domain/scenario-generalization-search.js](../src/domain/scenario-generalization-search.js) | 139 | `generalizationSearchFeedback`、`createGeneralizationSearch`、`nextGeneralizationCandidate` |
| [src/domain/scenario-generalization-snapshot.js](../src/domain/scenario-generalization-snapshot.js) | 46 | `captureGeneralizationAnalysisConfig`、`projectGeneralizationResults` |
| [src/domain/scenario-generalization-source.js](../src/domain/scenario-generalization-source.js) | 11 | `captureGeneralizationSource` |
| [src/domain/scenario-generalization.js](../src/domain/scenario-generalization.js) | 243 | `trajectorySegmentDimension`、`generalizationDimensions`、`generalizationAllowedRange`、`generalizationRangeIssue`、`generalizationSearchSpace`、`cumulativeGeneralizationCoverage`、`recommendNominalSampleCount`、`generatePlannedNominalVariants` 等 9 项 |
| [src/domain/scenario-grounding.js](../src/domain/scenario-grounding.js) | 26 | `actorSurfaceHit`、`actorSupportSamples`、`actorSupportOffset` |
| [src/domain/scenario-import.js](../src/domain/scenario-import.js) | 72 | `writeScenarioXml`、`unusedControllerCatalog`、`inferScenarioDuration`、`inspectScenario`、`prepareScenario` |
| [src/domain/scenario-library-categories.js](../src/domain/scenario-library-categories.js) | 16 | `libraryCategorySection`、`libraryCategoryScope`、`libraryCategoryMatches`、`libraryCategoryKey`、`libraryCategoryPatch` |
| [src/domain/scenario-library-metadata.js](../src/domain/scenario-library-metadata.js) | 37 | `describeLibraryScenario` |
| [src/domain/scenario-library-upload.js](../src/domain/scenario-library-upload.js) | 31 | `inspectLibraryUpload`、`prepareLibraryUpload` |
| [src/domain/scenario-local/ego-path.js](../src/domain/scenario-local/ego-path.js) | 14 | `egoReferencePath`、`localEgoStates`、`setupEgoPath` |
| [src/domain/scenario-low-speed-risk.js](../src/domain/scenario-low-speed-risk.js) | 20 | `LOW_SPEED_BASELINE_MODEL`、`LOW_SPEED_LIMIT_MPS`、`declaredScenarioRiskModel`、`prepareLowSpeedRiskRun` |
| [src/domain/scenario-map-validation.js](../src/domain/scenario-map-validation.js) | 30 | `validateScenarioInitialMap`、`validateScenarioTrajectoryMap` |
| [src/domain/scenario-motion.js](../src/domain/scenario-motion.js) | 16 | `scenarioMotionActions` |
| [src/domain/scenario-naming.js](../src/domain/scenario-naming.js) | 3 | `scenarioBatchCode`、`scenarioName`、`scenarioFileName` |
| [src/domain/scenario-package.js](../src/domain/scenario-package.js) | 40 | `scenarioZip`、`buildScenarioPackage` |
| [src/domain/scenario-parameter-distribution.js](../src/domain/scenario-parameter-distribution.js) | 31 | `readDeterministicScenarioDistribution` |
| [src/domain/scenario-preview-frame.js](../src/domain/scenario-preview-frame.js) | 10 | `scenarioPreviewHeading`、`previewPlanePoint` |
| [src/domain/scenario-recording-template.js](../src/domain/scenario-recording-template.js) | 38 | `recordingActorChoices`、`recordingTemplate` |
| [src/domain/scenario-replay-inputs.js](../src/domain/scenario-replay-inputs.js) | 120 | `replayMotionRole`、`replayEnvironmentInputs`、`retainScenarioReplayInputs`、`scenarioReplayInputFragments` |
| [src/domain/scenario-risk-baseline.js](../src/domain/scenario-risk-baseline.js) | 153 | `UNBRAKED_BASELINE_MODEL`、`prepareUnbrakedRiskRun`、`riskBaselineMetadata` |
| [src/domain/scenario-risk-presentation.js](../src/domain/scenario-risk-presentation.js) | 107 | `summarizeBrakingRisk` |
| [src/domain/scenario-risk.js](../src/domain/scenario-risk.js) | 298 | `createScenarioRiskDiagnostic`、`evaluateScenarioRisk`、`createScenarioBrakingPreview` |
| [src/domain/scenario-road-context.js](../src/domain/scenario-road-context.js) | 20 | `readScenarioRoadContext` |
| [src/domain/scenario-road-fit-lanes.js](../src/domain/scenario-road-fit-lanes.js) | 28 | `roadTypes`、`direction`、`lanesAt`、`connectedLanes` |
| [src/domain/scenario-road-fit-match.js](../src/domain/scenario-road-fit-match.js) | 173 | `sourceTrackAlignment`、`createTopologyRoadMatcher` |
| [src/domain/scenario-road-fit.js](../src/domain/scenario-road-fit.js) | 174 | `fitScenarioVehicles` |
| [src/domain/scenario-rule-observations.js](../src/domain/scenario-rule-observations.js) | 43 | `RULE_LIGHT_TYPES`、`scenarioRuleInputProgram`、`scenarioRuleObservations` |
| [src/domain/scenario-sampling-grid.js](../src/domain/scenario-sampling-grid.js) | 36 | `samplingGrid`、`samplingGridValue`、`quantizeGeneralizationValue`、`onSamplingGrid` |
| [src/domain/scenario-signal-binding.js](../src/domain/scenario-signal-binding.js) | 18 | `routeSignalBindings`、`boundSignalStates` |
| [src/domain/scenario-signal-timing.js](../src/domain/scenario-signal-timing.js) | 33 | `signalTimingStates`、`normalizeSignalTiming`、`sampleSignalColor`、`sampleSignalTiming`、`sourceSignalStartTime`、`signalReplayTimes` |
| [src/domain/scenario-signals.js](../src/domain/scenario-signals.js) | 57 | `signalColors`、`signalProgramColor`、`bridgeScenarioSignals` |
| [src/domain/scenario-standard-tags.js](../src/domain/scenario-standard-tags.js) | 18 | `matchStandardScenarioTags`、`matchStandardRoadTags`、`standardScenarioDescription` |
| [src/domain/scenario-termination-policy.js](../src/domain/scenario-termination-policy.js) | 26 | `XOSC_STOP_POLICY`、`SCENARIO_DURATION_CAP`、`LIBRARY_REPLAY_DURATION_CAP`、`scenarioStopTrigger`、`scenarioTerminationPlan` |
| [src/domain/scenario-trajectory-colors.js](../src/domain/scenario-trajectory-colors.js) | 20 | `scenarioTrajectoryColor` |
| [src/domain/scenario-trajectory-edit.js](../src/domain/scenario-trajectory-edit.js) | 421 | `editableScenarioActors`、`controlsForScenarioActor`、`applyScenarioActorControls`、`translateScenarioControls`、`insertScenarioActorControl`、`removeScenarioActorControls`、`smoothScenarioActorControls`、`redrawScenarioActorSegment` 等 10 项 |
| [src/domain/scenario-trajectory-validation.js](../src/domain/scenario-trajectory-validation.js) | 81 | `isAtlasTimedReplay`、`validateReplayPedestrianMotion`、`validateScenarioTrajectories` |
| [src/domain/scenario-workflow.js](../src/domain/scenario-workflow.js) | 11 | `scenarioWorkflowState` |
| [src/domain/shape-spline.js](../src/domain/shape-spline.js) | 142 | `cubicValue`、`cubicDerivative`、`cubicSecond`、`clampedSpline`、`curveLength`、`restrictCubic`、`splineGeometry`、`curvatureAt` 等 9 项 |
| [src/domain/traffic-lights.js](../src/domain/traffic-lights.js) | 12 | `isCatalogTrafficLight`、`resolveTrafficLight` |
| [src/domain/traffic-signs.js](../src/domain/traffic-signs.js) | 35 | `configuredTrafficSignKinds`、`resolveTrafficSign` |
| [src/domain/vegetation-layout.js](../src/domain/vegetation-layout.js) | 11 | `vegetationLayout` |
| [src/domain/vehicle-preview-lighting.js](../src/domain/vehicle-preview-lighting.js) | 42 | `isPreviewCar`、`previewVehicleLighting`、`futureScenarioHeading`、`futureRouteHeading` |
| [src/domain/viewer-connect.js](../src/domain/viewer-connect.js) | 109 | `connectViewerXml` |
| [src/domain/viewer-delete.js](../src/domain/viewer-delete.js) | 105 | `spans`、`deleteViewerRoad`、`deleteViewerJunction`、`deleteViewerRoads` |
| [src/domain/viewer-design.js](../src/domain/viewer-design.js) | 110 | `roadAccessories`、`configureRoad`、`createRoad`、`readRoadDesign` |
| [src/domain/viewer-detail.js](../src/domain/viewer-detail.js) | 7 | `projectedDiameter`、`detailLevel`、`renderPixelRatio` |
| [src/domain/viewer-environment.js](../src/domain/viewer-environment.js) | 20 | `environmentKinds`、`inferredEnvironment`、`resolveEnvironment`、`environmentProfile` |
| [src/domain/viewer-groups.js](../src/domain/viewer-groups.js) | 75 | `indexRoundabouts`、`groupMovePoints`、`moveViewerGroup` |
| [src/domain/viewer-inspection.js](../src/domain/viewer-inspection.js) | 15 | `indexJunctions`、`canFocusSelection` |
| [src/domain/viewer-junction-connect.js](../src/domain/viewer-junction-connect.js) | 28 | `connectViewerJunction` |
| [src/domain/viewer-junction-context.js](../src/domain/viewer-junction-context.js) | 21 | `readJunctionContext` |
| [src/domain/viewer-junction.js](../src/domain/viewer-junction.js) | 38 | `assignViewerJunction` |
| [src/domain/viewer-lane-properties.js](../src/domain/viewer-lane-properties.js) | 20 | `LANE_TYPES`、`readLaneProperties`、`editLaneProperties` |
| [src/domain/viewer-lane-sections.js](../src/domain/viewer-lane-sections.js) | 47 | `normalizeViewerLaneSections` |
| [src/domain/viewer-lod-cache.js](../src/domain/viewer-lod-cache.js) | 13 | `sameLODValues`、`topVisibleLOD` |
| [src/domain/viewer-map.js](../src/domain/viewer-map.js) | 182 | `profileValue`、`readMapStream`、`parseViewerRoad`、`surfacePoint`、`sampleViewerRoad` |
| [src/domain/viewer-optimize.js](../src/domain/viewer-optimize.js) | 237 | `optimizeViewerRoad`、`createViewerJunctionMovements`、`optimizeViewerJunction`、`laneEditorOptions`、`editLaneMovements` |
| [src/domain/viewer-road-index.js](../src/domain/viewer-road-index.js) | 53 | `createRoadIndexAccumulator`、`buildViewerRoadIndex`、`validateViewerRoadIndex`、`readIndexedRoads`、`readIndexedContext`、`createFileRoadIndexCache` |
| [src/domain/viewer-roundabout.js](../src/domain/viewer-roundabout.js) | 46 | `createViewerRoundabout` |
| [src/domain/viewer-route-repair.js](../src/domain/viewer-route-repair.js) | 89 | `repairRouteIssue` |
| [src/domain/viewer-route.js](../src/domain/viewer-route.js) | 186 | `laneCenter`、`routeRoadFingerprint`、`routeJunctionFingerprint`、`routeRepairAligned`、`routeRepairReferenceCompatible`、`planRouteIssueRepair`、`routeIssueRepairability`、`buildRouteGraph` 等 10 项 |
| [src/domain/viewer-shape.js](../src/domain/viewer-shape.js) | 247 | `roadShapePoints`、`readRoadShapeOptions`、`editRoadShape`、`editSingleRoadShape`、`remapStations`、`extendRoadShape`、`moveRoad` |
| [src/domain/viewer-structure-template.js](../src/domain/viewer-structure-template.js) | 43 | `serializeTemplateNode`、`importStructureTemplate` |
| [src/domain/viewer-template-parameters.js](../src/domain/viewer-template-parameters.js) | 61 | `templateParameters`、`configureStructureTemplate` |
| [src/domain/viewer-utf8.js](../src/domain/viewer-utf8.js) | 2 | `viewerUtf8Bytes` |
| [src/domain/xml-format.js](../src/domain/xml-format.js) | 49 | `formatXml` |
| [src/domain/xml-lite.js](../src/domain/xml-lite.js) | 102 | `xmlEscape`、`qualifiedNameOf`、`parseXml`、`child`、`children`、`descendants`、`serializeXml` |

## 后端服务与持久执行

共 25 个文件。

| 文件 | 物理行 | 导出符号／定位信息 |
| --- | ---: | --- |
| [src/server.js](../src/server.js) | 100 | `createAtlasServer` |
| [src/server/atlas-automatic-task.js](../src/server/atlas-automatic-task.js) | 89 | `createAutomaticExecutor` |
| [src/server/atlas-count-index.js](../src/server/atlas-count-index.js) | 9 | `initializeCountIndex`、`updateCountIndex`、`incrementRecordCount`、`readCountIndex` |
| [src/server/atlas-database.js](../src/server/atlas-database.js) | 15 | `createAtlasDatabase` |
| [src/server/atlas-functional-index.js](../src/server/atlas-functional-index.js) | 20 | `initializeFunctionalIndex`、`updateFunctionalIndex`、`functionalStatistics` |
| [src/server/atlas-project-api.js](../src/server/atlas-project-api.js) | 94 | `createProjectAPI` |
| [src/server/atlas-project-store.js](../src/server/atlas-project-store.js) | 33 | `assertProjectId`、`atomicJson`、`createProjectStore` |
| [src/server/atlas-project-zip.js](../src/server/atlas-project-zip.js) | 38 | `exportProjectZip`、`importProjectZip` |
| [src/server/atlas-task-service.js](../src/server/atlas-task-service.js) | 168 | `createTaskService` |
| [src/server/atlas-task-worker.js](../src/server/atlas-task-worker.js) | 77 | 脚本／事件处理；参见文件内容 |
| [src/server/open-raster.js](../src/server/open-raster.js) | 14 | `validateRasterRange`、`proxyOpenRaster` |
| [src/server/raster-origin.js](../src/server/raster-origin.js) | 11 | `validateRasterOrigin`、`rasterCORS` |
| [src/server/runtime-info.js](../src/server/runtime-info.js) | 20 | `sourceFingerprint`、`createRuntimeInfo` |
| [src/server/runtime-restart.js](../src/server/runtime-restart.js) | 16 | `validateRestartRequest` |
| [src/server/scenario-child.js](../src/server/scenario-child.js) | 36 | `runScenarioChild` |
| [src/server/scenario-log.js](../src/server/scenario-log.js) | 19 | `scenarioLogDiagnostics` |
| [src/server/scenario-map-compatibility.js](../src/server/scenario-map-compatibility.js) | 61 | `scenarioMapStationPatches`、`patchScenarioMapCopy`、`resolveScenarioSignalReferences` |
| [src/server/scenario-origin.js](../src/server/scenario-origin.js) | 28 | `assertAtlasHost`、`assertScenarioOrigin` |
| [src/server/scenario-resources.js](../src/server/scenario-resources.js) | 18 | `resolveLocalScenarioResources` |
| [src/server/scenario-service.js](../src/server/scenario-service.js) | 86 | `createScenarioService` |
| [src/server/storage-adapter.js](../src/server/storage-adapter.js) | 12 | `createStorageAdapter` |
| [src/server/storage-directory-picker.js](../src/server/storage-directory-picker.js) | 52 | `assertLocalDirectoryRequest`、`selectStorageDirectory` |
| [src/server/storage-location.js](../src/server/storage-location.js) | 32 | `loadStorageLocation`、`saveStorageLocation` |
| [src/server/storage-migration.js](../src/server/storage-migration.js) | 53 | `verifyStorageCopy`、`copyStorageVerified` |
| [src/server/viewer-gis.js](../src/server/viewer-gis.js) | 54 | `resolveViewerGIS`、`readGISRequest` |

## 浏览器页面、交互与 Worker

共 152 个文件。

| 文件 | 物理行 | 导出符号／定位信息 |
| --- | ---: | --- |
| [src/web/atlas-controls.css](../src/web/atlas-controls.css) | 38 | 界面样式 |
| [src/web/atlas-header.css](../src/web/atlas-header.css) | 14 | 界面样式 |
| [src/web/atlas-project-worker.js](../src/web/atlas-project-worker.js) | 85 | 脚本／事件处理；参见文件内容 |
| [src/web/atlas-runtime-info.js](../src/web/atlas-runtime-info.js) | 12 | `queryAtlasRuntime` |
| [src/web/atlas-runtime-restart.js](../src/web/atlas-runtime-restart.js) | 34 | `restartAtlasRuntime` |
| [src/web/atlas-runtime-status.css](../src/web/atlas-runtime-status.css) | 17 | 界面样式 |
| [src/web/atlas-runtime-status.js](../src/web/atlas-runtime-status.js) | 45 | `registerAtlasRestartSave`、`setupAtlasRuntimeStatus` |
| [src/web/automatic-flow.js](../src/web/automatic-flow.js) | 18 | `renderAutomaticFlow` |
| [src/web/automatic-generalization.css](../src/web/automatic-generalization.css) | 24 | 界面样式 |
| [src/web/automatic-generalization.html](../src/web/automatic-generalization.html) | 11 | 页面入口 |
| [src/web/automatic-generalization.js](../src/web/automatic-generalization.js) | 187 | 脚本／事件处理；参见文件内容 |
| [src/web/automatic-panel.css](../src/web/automatic-panel.css) | 5 | 界面样式 |
| [src/web/automatic-task-inspector.js](../src/web/automatic-task-inspector.js) | 45 | `automaticRevisionURL`、`renderAutomaticTaskInspector`、`automaticStagePage` |
| [src/web/automatic-template-panel.js](../src/web/automatic-template-panel.js) | 7 | `installAutomaticTemplatePanel` |
| [src/web/braking-risk.css](../src/web/braking-risk.css) | 40 | 界面样式 |
| [src/web/database-settings-ui.js](../src/web/database-settings-ui.js) | 88 | `installDatabaseSettings`、`openDatabaseSettings` |
| [src/web/functional-framework.css](../src/web/functional-framework.css) | 1 | 界面样式 |
| [src/web/functional-framework.html](../src/web/functional-framework.html) | 1 | 页面入口 |
| [src/web/functional-framework.js](../src/web/functional-framework.js) | 18 | 脚本／事件处理；参见文件内容 |
| [src/web/functional-units.html](../src/web/functional-units.html) | 1 | 页面入口 |
| [src/web/functional-units.js](../src/web/functional-units.js) | 39 | 脚本／事件处理；参见文件内容 |
| [src/web/generalization-analysis-client.js](../src/web/generalization-analysis-client.js) | 44 | `createGeneralizationAnalysisClient` |
| [src/web/generalization-analysis-worker.js](../src/web/generalization-analysis-worker.js) | 14 | 脚本／事件处理；参见文件内容 |
| [src/web/generalization-issues.js](../src/web/generalization-issues.js) | 57 | `renderGeneralizationIssues` |
| [src/web/generalization-results.css](../src/web/generalization-results.css) | 47 | 界面样式 |
| [src/web/generalization-results.html](../src/web/generalization-results.html) | 48 | 页面入口 |
| [src/web/generalization-results.js](../src/web/generalization-results.js) | 162 | 脚本／事件处理；参见文件内容 |
| [src/web/generalization-scatter.js](../src/web/generalization-scatter.js) | 22 | `createGeneralizationScatter` |
| [src/web/latest-refresh.js](../src/web/latest-refresh.js) | 16 | `createLatestRefresh` |
| [src/web/local-database-worker.js](../src/web/local-database-worker.js) | 33 | 脚本／事件处理；参见文件内容 |
| [src/web/local-database.js](../src/web/local-database.js) | 12 | `ensureLocalDatabase`、`flushLocalDatabase`、`refreshLocalDatabase`、`ensureLibraryDatabase`、`flushLibraryDatabase`、`deleteLocalDatabaseAsset` |
| [src/web/risk-replay.html](../src/web/risk-replay.html) | 1 | 页面入口 |
| [src/web/risk-replay.js](../src/web/risk-replay.js) | 5 | 脚本／事件处理；参见文件内容 |
| [src/web/scenario-archive-actions-worker.js](../src/web/scenario-archive-actions-worker.js) | 6 | `archivedPreview` |
| [src/web/scenario-archive-actions.js](../src/web/scenario-archive-actions.js) | 2 | `archiveAction`、`previewArchive` |
| [src/web/scenario-archive-recovery-ui.js](../src/web/scenario-archive-recovery-ui.js) | 22 | `setupArchiveRecoveryUI` |
| [src/web/scenario-archive-recovery.js](../src/web/scenario-archive-recovery.js) | 43 | `createArchiveRecovery` |
| [src/web/scenario-asset-storage.js](../src/web/scenario-asset-storage.js) | 112 | `writeProjectAssets`、`listScenarioAssets`、`getScenarioAsset`、`getScenarioContext`、`saveScenarioAssets`、`commitRecoveredAsset`、`planArchiveRecovery`、`normalizeArchiveQuery` 等 15 项 |
| [src/web/scenario-asset-timeline-view.js](../src/web/scenario-asset-timeline-view.js) | 38 | `createScenarioTimelineView` |
| [src/web/scenario-library-add.js](../src/web/scenario-library-add.js) | 30 | `setupLibraryAdd` |
| [src/web/scenario-library-availability.js](../src/web/scenario-library-availability.js) | 19 | `libraryAvailability` |
| [src/web/scenario-library-dashboard.css](../src/web/scenario-library-dashboard.css) | 114 | 界面样式 |
| [src/web/scenario-library-dashboard.html](../src/web/scenario-library-dashboard.html) | 4 | 页面入口 |
| [src/web/scenario-library-dashboard.js](../src/web/scenario-library-dashboard.js) | 67 | 脚本／事件处理；参见文件内容 |
| [src/web/scenario-library-data.js](../src/web/scenario-library-data.js) | 28 | `libraryURL`、`readLibraryInventory`、`readLibrary`、`readTemplate`、`filterLibrary`、`libraryPage`、`readTemplateForRepair` |
| [src/web/scenario-library-distribution.js](../src/web/scenario-library-distribution.js) | 48 | `mountLibraryDistribution` |
| [src/web/scenario-library-management.js](../src/web/scenario-library-management.js) | 75 | `setupLibraryManagement` |
| [src/web/scenario-library-preview-worker.js](../src/web/scenario-library-preview-worker.js) | 24 | 脚本／事件处理；参见文件内容 |
| [src/web/scenario-library-preview.js](../src/web/scenario-library-preview.js) | 102 | `libraryPreviewData`、`renderLibraryPreview`、`buildLibraryMapPreview`、`loadLibraryReplay`、`executeLibrarySource` |
| [src/web/scenario-library-repair.js](../src/web/scenario-library-repair.js) | 120 | `mountLibraryRepair` |
| [src/web/scenario-library-storage.js](../src/web/scenario-library-storage.js) | 81 | `writeProjectTemplates`、`BUILT_IN_LIBRARY_CATEGORIES`、`listLocalTemplates`、`getLocalTemplate`、`readLibraryManagement`、`readLibrarySnapshot`、`getLibraryCategories`、`readLibraryMetadata` 等 16 项 |
| [src/web/scenario-library-timeline-storage.js](../src/web/scenario-library-timeline-storage.js) | 12 | `readObservedInventory` |
| [src/web/scenario-library-tree.js](../src/web/scenario-library-tree.js) | 123 | `librarySection`、`mountLibraryTree` |
| [src/web/scenario-library.css](../src/web/scenario-library.css) | 137 | 界面样式 |
| [src/web/scenario-library.html](../src/web/scenario-library.html) | 8 | 页面入口 |
| [src/web/scenario-library.js](../src/web/scenario-library.js) | 117 | 脚本／事件处理；参见文件内容 |
| [src/web/scenario-recording-template.js](../src/web/scenario-recording-template.js) | 33 | `mountRecordingTemplate` |
| [src/web/scenario-rule-evidence.js](../src/web/scenario-rule-evidence.js) | 74 | `mountRuleEvidence` |
| [src/web/scenario-rule-preview.js](../src/web/scenario-rule-preview.js) | 58 | `drawRuleConditions`、`drawRuleSignal`、`drawRuleVehicleLights` |
| [src/web/scenario-standard-evidence.js](../src/web/scenario-standard-evidence.js) | 31 | `mountStandardEvidence` |
| [src/web/scenario-storage-maintenance.js](../src/web/scenario-storage-maintenance.js) | 39 | `inspectScenarioStorage` |
| [src/web/scenario-storage-panel.js](../src/web/scenario-storage-panel.js) | 23 | `installStoragePanel` |
| [src/web/scenario-storage-worker.js](../src/web/scenario-storage-worker.js) | 6 | 脚本／事件处理；参见文件内容 |
| [src/web/scenario-template-counts.js](../src/web/scenario-template-counts.js) | 6 | `readTemplateCounts`、`migrateCachedScenarioCounts` |
| [src/web/scenario-template-replay.js](../src/web/scenario-template-replay.js) | 7 | `mountTemplateReplay` |
| [src/web/scenario-unit-input.js](../src/web/scenario-unit-input.js) | 5 | `setUnitInput`、`readUnitInput`、`nativeInputNumber` |
| [src/web/task-center.css](../src/web/task-center.css) | 43 | 界面样式 |
| [src/web/task-center.html](../src/web/task-center.html) | 1 | 页面入口 |
| [src/web/task-center.js](../src/web/task-center.js) | 54 | 脚本／事件处理；参见文件内容 |
| [src/web/task-distribution-replay.js](../src/web/task-distribution-replay.js) | 55 | `openDistributionReplay` |
| [src/web/trajectory-curve-controls.js](../src/web/trajectory-curve-controls.js) | 107 | `createTrajectoryCurveControls` |
| [src/web/trajectory-segment-controls.js](../src/web/trajectory-segment-controls.js) | 58 | `createTrajectorySegmentControls` |
| [src/web/viewer-actor-animation.js](../src/web/viewer-actor-animation.js) | 27 | `setupActorAnimation` |
| [src/web/viewer-alignment.js](../src/web/viewer-alignment.js) | 22 | `setupAlignment` |
| [src/web/viewer-archived-results-channel.js](../src/web/viewer-archived-results-channel.js) | 18 | `connectArchivedResults` |
| [src/web/viewer-assets.js](../src/web/viewer-assets.js) | 75 | `loadEnvironmentAssets` |
| [src/web/viewer-braking-risk.js](../src/web/viewer-braking-risk.js) | 63 | `createBrakingRiskView` |
| [src/web/viewer-building-ground.js](../src/web/viewer-building-ground.js) | 14 | `drapeBuildings` |
| [src/web/viewer-catalog.js](../src/web/viewer-catalog.js) | 16 | `mapSearchBBox`、`setupCatalog` |
| [src/web/viewer-connect-worker.js](../src/web/viewer-connect-worker.js) | 42 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-default-map.js](../src/web/viewer-default-map.js) | 15 | `setupDefaultMap` |
| [src/web/viewer-design-ui.js](../src/web/viewer-design-ui.js) | 86 | `setupRoadDesign` |
| [src/web/viewer-dimension-evidence.js](../src/web/viewer-dimension-evidence.js) | 35 | `createDimensionEvidenceTooltip` |
| [src/web/viewer-export-worker.js](../src/web/viewer-export-worker.js) | 2 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-furniture-assets.js](../src/web/viewer-furniture-assets.js) | 28 | `drawAssetFurniture` |
| [src/web/viewer-furniture.js](../src/web/viewer-furniture.js) | 84 | `drawFurniture` |
| [src/web/viewer-generalization-results-channel.js](../src/web/viewer-generalization-results-channel.js) | 52 | `createGeneralizationResultsPublisher`、`connectGeneralizationResults` |
| [src/web/viewer-generalization-run-cache.js](../src/web/viewer-generalization-run-cache.js) | 140 | `prepareGeneralizationRun`、`prepareGeneralizationRunPacket`、`createGeneralizationRunCache` |
| [src/web/viewer-generalization-storage.js](../src/web/viewer-generalization-storage.js) | 67 | `GENERALIZATION_STORAGE_VERSION`、`GENERALIZATION_EVIDENCE_VERSION`、`generalizationContextIdentity`、`validateGeneralizationCheckpoint`、`prepareGeneralizationRestore`、`createGeneralizationStorage` |
| [src/web/viewer-generalization-tasks.js](../src/web/viewer-generalization-tasks.js) | 49 | `createGeneralizationTasks` |
| [src/web/viewer-generalization-worker.js](../src/web/viewer-generalization-worker.js) | 32 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-geolocation-ui.js](../src/web/viewer-geolocation-ui.js) | 31 | `setupMapGeolocation` |
| [src/web/viewer-geolocation-worker.js](../src/web/viewer-geolocation-worker.js) | 2 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-gis-layers.js](../src/web/viewer-gis-layers.js) | 68 | `setupGISLayers` |
| [src/web/viewer-gis-workspace.js](../src/web/viewer-gis-workspace.js) | 24 | `setupGISWorkspace` |
| [src/web/viewer-help.js](../src/web/viewer-help.js) | 54 | `setupHelpTips` |
| [src/web/viewer-indexed-worker.js](../src/web/viewer-indexed-worker.js) | 37 | `createIndexedMapWorker`、`inspectIndexedMapCache` |
| [src/web/viewer-junction-traffic-ui.js](../src/web/viewer-junction-traffic-ui.js) | 96 | `setupJunctionTraffic` |
| [src/web/viewer-junction-workspace.js](../src/web/viewer-junction-workspace.js) | 53 | `setupJunctionWorkspace` |
| [src/web/viewer-lane-location-scene.js](../src/web/viewer-lane-location-scene.js) | 5 | `setupLaneLocationScene` |
| [src/web/viewer-lane-locator.js](../src/web/viewer-lane-locator.js) | 6 | `createLaneLocator` |
| [src/web/viewer-lane-properties-ui.js](../src/web/viewer-lane-properties-ui.js) | 8 | `setupLaneProperties` |
| [src/web/viewer-map-interactions.js](../src/web/viewer-map-interactions.js) | 27 | `setupMapInteractions` |
| [src/web/viewer-move-ui.js](../src/web/viewer-move-ui.js) | 20 | `setupRoadMove` |
| [src/web/viewer-osm-worker.js](../src/web/viewer-osm-worker.js) | 10 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-panels.js](../src/web/viewer-panels.js) | 29 | `createFloatingPanels` |
| [src/web/viewer-project-ui.js](../src/web/viewer-project-ui.js) | 24 | `projectWorker`、`projectRequest`、`requestPersistentTask`、`setupProjectUI` |
| [src/web/viewer-raster-worker.js](../src/web/viewer-raster-worker.js) | 40 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-resource.js](../src/web/viewer-resource.js) | 2 | `disposeImported` |
| [src/web/viewer-risk-diagnostic.js](../src/web/viewer-risk-diagnostic.js) | 43 | `openRiskDiagnostic` |
| [src/web/viewer-road-design-form.js](../src/web/viewer-road-design-form.js) | 42 | `setupRoadDesignForm` |
| [src/web/viewer-road-lighting.js](../src/web/viewer-road-lighting.js) | 24 | `createRoadLighting` |
| [src/web/viewer-roundabout-ui.js](../src/web/viewer-roundabout-ui.js) | 29 | `setupRoundabout` |
| [src/web/viewer-route-car.js](../src/web/viewer-route-car.js) | 29 | `loadRouteCar` |
| [src/web/viewer-route-diagnostics.js](../src/web/viewer-route-diagnostics.js) | 13 | `setupRouteDiagnostics` |
| [src/web/viewer-route-edit-scene.js](../src/web/viewer-route-edit-scene.js) | 73 | `setupRouteEditor` |
| [src/web/viewer-route-edit-ui.js](../src/web/viewer-route-edit-ui.js) | 121 | `setupRouteControlEditor` |
| [src/web/viewer-route-scene.js](../src/web/viewer-route-scene.js) | 79 | `setupRouteScene` |
| [src/web/viewer-route-ui.js](../src/web/viewer-route-ui.js) | 104 | `setupRoutePlanner` |
| [src/web/viewer-route-worker.js](../src/web/viewer-route-worker.js) | 8 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-scenario-action-ui.js](../src/web/viewer-scenario-action-ui.js) | 57 | `setupScenarioActionUI` |
| [src/web/viewer-scenario-actors.js](../src/web/viewer-scenario-actors.js) | 49 | `loadScenarioActor`、`poseScenarioActor`、`setupScenarioActors` |
| [src/web/viewer-scenario-capacity.js](../src/web/viewer-scenario-capacity.js) | 11 | `queryScenarioCapacity` |
| [src/web/viewer-scenario-compile.js](../src/web/viewer-scenario-compile.js) | 51 | `createScenarioCompiler` |
| [src/web/viewer-scenario-files.js](../src/web/viewer-scenario-files.js) | 7 | `scenarioFolderEntries`、`scenarioUploadedEntries` |
| [src/web/viewer-scenario-generalization-ui.js](../src/web/viewer-scenario-generalization-ui.js) | 368 | `setupScenarioGeneralizationUI` |
| [src/web/viewer-scenario-library-save.js](../src/web/viewer-scenario-library-save.js) | 24 | `setupLibrarySave` |
| [src/web/viewer-scenario-signal-timeline.js](../src/web/viewer-scenario-signal-timeline.js) | 33 | `sourceSignalTimeline`、`signalTimelineSpans`、`signalSummaryTimeline` |
| [src/web/viewer-scenario-signal-ui.js](../src/web/viewer-scenario-signal-ui.js) | 99 | `setupScenarioSignalUI` |
| [src/web/viewer-scenario-trajectory-ui.js](../src/web/viewer-scenario-trajectory-ui.js) | 214 | `setupScenarioTrajectoryUI` |
| [src/web/viewer-scenario-trajectory.js](../src/web/viewer-scenario-trajectory.js) | 203 | `setupScenarioTrajectoryEditor` |
| [src/web/viewer-scenario-ui.js](../src/web/viewer-scenario-ui.js) | 204 | `setupScenarioImport` |
| [src/web/viewer-scenario-worker.js](../src/web/viewer-scenario-worker.js) | 26 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-scene.js](../src/web/viewer-scene.js) | 334 | `createMapScene` |
| [src/web/viewer-session.js](../src/web/viewer-session.js) | 26 | `createSessionCache` |
| [src/web/viewer-shape-handles.js](../src/web/viewer-shape-handles.js) | 110 | `shapeHandles` |
| [src/web/viewer-sky.js](../src/web/viewer-sky.js) | 25 | `createSky` |
| [src/web/viewer-structure-templates-ui.js](../src/web/viewer-structure-templates-ui.js) | 64 | `setupStructureTemplates` |
| [src/web/viewer-surfaces.js](../src/web/viewer-surfaces.js) | 22 | `surfaceMaterial`、`surfaceUV` |
| [src/web/viewer-template-archive.js](../src/web/viewer-template-archive.js) | 52 | `createTemplateArchive` |
| [src/web/viewer-template-ui.js](../src/web/viewer-template-ui.js) | 24 | `setupTemplateCards` |
| [src/web/viewer-tiles.js](../src/web/viewer-tiles.js) | 18 | `setupTileLayer` |
| [src/web/viewer-traffic-light-state.js](../src/web/viewer-traffic-light-state.js) | 17 | `trafficLightRevision`、`manualTrafficLightState`、`trafficLightState`、`setTrafficLightOverride`、`setPreviewTrafficLights`、`setTrafficLightMap`、`appendTrafficLightControl` |
| [src/web/viewer-traffic-light-texture.js](../src/web/viewer-traffic-light-texture.js) | 8 | `trafficLightTexture` |
| [src/web/viewer-traffic-selection.js](../src/web/viewer-traffic-selection.js) | 21 | `setupTrafficSelection` |
| [src/web/viewer-traffic-signs.js](../src/web/viewer-traffic-signs.js) | 33 | `drawTrafficSigns` |
| [src/web/viewer-vehicle-lights.js](../src/web/viewer-vehicle-lights.js) | 74 | `createVehicleLighting` |
| [src/web/viewer-worker.js](../src/web/viewer-worker.js) | 32 | 脚本／事件处理；参见文件内容 |
| [src/web/viewer-xml-download.js](../src/web/viewer-xml-download.js) | 2 | `formattedXmlFile` |
| [src/web/viewer.css](../src/web/viewer.css) | 572 | 界面样式 |
| [src/web/viewer.html](../src/web/viewer.html) | 27 | 页面入口 |
| [src/web/viewer.js](../src/web/viewer.js) | 472 | 脚本／事件处理；参见文件内容 |

## 启动、资源生产与工程脚本

共 86 个文件。

| 文件 | 物理行 | 导出符号／定位信息 |
| --- | ---: | --- |
| [scripts/analyze-template-features.py](../scripts/analyze-template-features.py) | 64 | 脚本／事件处理；参见文件内容 |
| [scripts/assemble-polyhaven-environment.mjs](../scripts/assemble-polyhaven-environment.mjs) | 39 | 脚本／事件处理；参见文件内容 |
| [scripts/audit-source-template-candidates.mjs](../scripts/audit-source-template-candidates.mjs) | 49 | 脚本／事件处理；参见文件内容 |
| [scripts/audit-source-templates.py](../scripts/audit-source-templates.py) | 53 | 脚本／事件处理；参见文件内容 |
| [scripts/audit-template-connectivity.mjs](../scripts/audit-template-connectivity.mjs) | 21 | 脚本／事件处理；参见文件内容 |
| [scripts/augment-capability-completion.mjs](../scripts/augment-capability-completion.mjs) | 79 | 脚本／事件处理；参见文件内容 |
| [scripts/build-capability-completion.mjs](../scripts/build-capability-completion.mjs) | 114 | `buildCompletionInputs` |
| [scripts/build-ddt-standard-templates.mjs](../scripts/build-ddt-standard-templates.mjs) | 199 | 脚本／事件处理；参见文件内容 |
| [scripts/build-functional-capability-inputs.mjs](../scripts/build-functional-capability-inputs.mjs) | 158 | `buildCapabilityInputs` |
| [scripts/build-functional-road-references.mjs](../scripts/build-functional-road-references.mjs) | 55 | 脚本／事件处理；参见文件内容 |
| [scripts/build-functional-scenario-matrix.mjs](../scripts/build-functional-scenario-matrix.mjs) | 199 | `functionalMatrixCases`、`buildFunctionalReferences` |
| [scripts/build-road-lamps.py](../scripts/build-road-lamps.py) | 46 | 脚本／事件处理；参见文件内容 |
| [scripts/capability-crossfloor.mjs](../scripts/capability-crossfloor.mjs) | 27 | `configureCrossFloor` |
| [scripts/capability-roundabout.mjs](../scripts/capability-roundabout.mjs) | 17 | `appendCapabilityRoundaboutExit` |
| [scripts/check-deployment.mjs](../scripts/check-deployment.mjs) | 19 | 脚本／事件处理；参见文件内容 |
| [scripts/check-repository.mjs](../scripts/check-repository.mjs) | 27 | `forbiddenRepositoryPath`、`sensitiveMatches` |
| [scripts/check-rule-schemas.py](../scripts/check-rule-schemas.py) | 43 | 脚本／事件处理；参见文件内容 |
| [scripts/community-manifest.mjs](../scripts/community-manifest.mjs) | 22 | 脚本／事件处理；参见文件内容 |
| [scripts/convert-community-model.py](../scripts/convert-community-model.py) | 26 | 脚本／事件处理；参见文件内容 |
| [scripts/decimate-community.py](../scripts/decimate-community.py) | 18 | 脚本／事件处理；参见文件内容 |
| [scripts/download-scenario-assets.mjs](../scripts/download-scenario-assets.mjs) | 10 | 脚本／事件处理；参见文件内容 |
| [scripts/download-sky-update.mjs](../scripts/download-sky-update.mjs) | 17 | 脚本／事件处理；参见文件内容 |
| [scripts/enrich-rule-template-evidence.py](../scripts/enrich-rule-template-evidence.py) | 447 | 脚本／事件处理；参见文件内容 |
| [scripts/expand-source-templates.py](../scripts/expand-source-templates.py) | 296 | 脚本／事件处理；参见文件内容 |
| [scripts/extract-ddt-standards.py](../scripts/extract-ddt-standards.py) | 127 | 脚本／事件处理；参见文件内容 |
| [scripts/extract-functional-framework.py](../scripts/extract-functional-framework.py) | 80 | 脚本／事件处理；参见文件内容 |
| [scripts/extract-functional-materials.py](../scripts/extract-functional-materials.py) | 61 | 脚本／事件处理；参见文件内容 |
| [scripts/extract-source-templates.py](../scripts/extract-source-templates.py) | 135 | 脚本／事件处理；参见文件内容 |
| [scripts/fetch-photo-skies.py](../scripts/fetch-photo-skies.py) | 6 | 脚本／事件处理；参见文件内容 |
| [scripts/fetch-polyhaven-environment.py](../scripts/fetch-polyhaven-environment.py) | 16 | 脚本／事件处理；参见文件内容 |
| [scripts/fetch-polyhaven-vegetation.py](../scripts/fetch-polyhaven-vegetation.py) | 17 | 脚本／事件处理；参见文件内容 |
| [scripts/finalize-low-speed-corridors.mjs](../scripts/finalize-low-speed-corridors.mjs) | 30 | `finalizeLowSpeedCorridors` |
| [scripts/find-source-circles.py](../scripts/find-source-circles.py) | 18 | 脚本／事件处理；参见文件内容 |
| [scripts/functional-exit-map.mjs](../scripts/functional-exit-map.mjs) | 18 | `functionalExitMap` |
| [scripts/generate-road-rule-templates.py](../scripts/generate-road-rule-templates.py) | 103 | 脚本／事件处理；参见文件内容 |
| [scripts/import-carla-templates.mjs](../scripts/import-carla-templates.mjs) | 66 | 脚本／事件处理；参见文件内容 |
| [scripts/import-scenario-library.mjs](../scripts/import-scenario-library.mjs) | 86 | 脚本／事件处理；参见文件内容 |
| [scripts/index-road-rule-templates.py](../scripts/index-road-rule-templates.py) | 28 | 脚本／事件处理；参见文件内容 |
| [scripts/index-source-features.mjs](../scripts/index-source-features.mjs) | 16 | 脚本／事件处理；参见文件内容 |
| [scripts/install-desktop-shortcut.mjs](../scripts/install-desktop-shortcut.mjs) | 40 | `installDesktopShortcut` |
| [scripts/install-sky-update.mjs](../scripts/install-sky-update.mjs) | 10 | 脚本／事件处理；参见文件内容 |
| [scripts/launch-atlas.mjs](../scripts/launch-atlas.mjs) | 116 | `launchAtlas` |
| [scripts/match-rule-template-maps.mjs](../scripts/match-rule-template-maps.mjs) | 125 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-community-lod.mjs](../scripts/prepare-community-lod.mjs) | 24 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-furniture-update.py](../scripts/prepare-furniture-update.py) | 33 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-route-model3.py](../scripts/prepare-route-model3.py) | 29 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-scenario-actors-v2.py](../scripts/prepare-scenario-actors-v2.py) | 514 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-scenario-actors-v3.py](../scripts/prepare-scenario-actors-v3.py) | 357 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-scenario-actors.py](../scripts/prepare-scenario-actors.py) | 115 | 脚本／事件处理；参见文件内容 |
| [scripts/prepare-traffic-head.py](../scripts/prepare-traffic-head.py) | 24 | 脚本／事件处理；参见文件内容 |
| [scripts/probe-capability-completion.mjs](../scripts/probe-capability-completion.mjs) | 17 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-capability-store.mjs](../scripts/publish-capability-store.mjs) | 42 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-ddt-standard-templates.mjs](../scripts/publish-ddt-standard-templates.mjs) | 27 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-functional-capability-inputs.mjs](../scripts/publish-functional-capability-inputs.mjs) | 41 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-functional-road-references.mjs](../scripts/publish-functional-road-references.mjs) | 11 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-functional-scenario-matrix.mjs](../scripts/publish-functional-scenario-matrix.mjs) | 18 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-rule-execution.mjs](../scripts/publish-rule-execution.mjs) | 66 | 脚本／事件处理；参见文件内容 |
| [scripts/publish-rule-template-maps.mjs](../scripts/publish-rule-template-maps.mjs) | 42 | 脚本／事件处理；参见文件内容 |
| [scripts/repair-capability-exports.mjs](../scripts/repair-capability-exports.mjs) | 48 | 脚本／事件处理；参见文件内容 |
| [scripts/repair-remaining-rule-packages.mjs](../scripts/repair-remaining-rule-packages.mjs) | 269 | 脚本／事件处理；参见文件内容 |
| [scripts/repair-road-rule-packages.mjs](../scripts/repair-road-rule-packages.mjs) | 174 | 脚本／事件处理；参见文件内容 |
| [scripts/repro-dsm90.mjs](../scripts/repro-dsm90.mjs) | 2 | 脚本／事件处理；参见文件内容 |
| [scripts/review-functional-scenario-matrix.mjs](../scripts/review-functional-scenario-matrix.mjs) | 30 | 脚本／事件处理；参见文件内容 |
| [scripts/rule-native-evidence.mjs](../scripts/rule-native-evidence.mjs) | 7 | `ruleDigest`、`nativeRuleDigest`、`assertRuleEvidence` |
| [scripts/rule-reference-helpers.mjs](../scripts/rule-reference-helpers.mjs) | 30 | `N`、`xml`、`ensure`、`pos`、`trigger`、`stop`、`privateAction`、`light` 等 21 项 |
| [scripts/run-capability-campaign.mjs](../scripts/run-capability-campaign.mjs) | 62 | `runCapabilityCampaign` |
| [scripts/scenario-runtime/run-scenario.py](../scripts/scenario-runtime/run-scenario.py) | 185 | 脚本／事件处理；参见文件内容 |
| [scripts/smoke-optimizations.mjs](../scripts/smoke-optimizations.mjs) | 47 | 脚本／事件处理；参见文件内容 |
| [scripts/start-atlas.mjs](../scripts/start-atlas.mjs) | 27 | 脚本／事件处理；参见文件内容 |
| [scripts/upgrade-traffic-textures.mjs](../scripts/upgrade-traffic-textures.mjs) | 21 | 脚本／事件处理；参见文件内容 |
| [scripts/validate-ddt-standard-templates.mjs](../scripts/validate-ddt-standard-templates.mjs) | 65 | 脚本／事件处理；参见文件内容 |
| [scripts/validate-rule-execution.mjs](../scripts/validate-rule-execution.mjs) | 35 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-alignment.mjs](../scripts/verify-alignment.mjs) | 10 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-building-alignment.mjs](../scripts/verify-building-alignment.mjs) | 4 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-capability-campaign.mjs](../scripts/verify-capability-campaign.mjs) | 73 | `verifyCapabilityCampaign` |
| [scripts/verify-capability-completion.mjs](../scripts/verify-capability-completion.mjs) | 37 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-capability-roundtrip.mjs](../scripts/verify-capability-roundtrip.mjs) | 49 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-catalog-live.mjs](../scripts/verify-catalog-live.mjs) | 9 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-exact-raster.mjs](../scripts/verify-exact-raster.mjs) | 1 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-gis-followup.mjs](../scripts/verify-gis-followup.mjs) | 17 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-gis-raster.mjs](../scripts/verify-gis-raster.mjs) | 16 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-gis-workspace.mjs](../scripts/verify-gis-workspace.mjs) | 9 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-inspection.mjs](../scripts/verify-inspection.mjs) | 36 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-lane-editor.mjs](../scripts/verify-lane-editor.mjs) | 19 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-optimization.mjs](../scripts/verify-optimization.mjs) | 23 | 脚本／事件处理；参见文件内容 |
| [scripts/verify-raster-origin.mjs](../scripts/verify-raster-origin.mjs) | 2 | 脚本／事件处理；参见文件内容 |

## 自动回归测试

共 164 个文件。

| 文件 | 物理行 | 导出符号／定位信息 |
| --- | ---: | --- |
| [tests/actor-animation.test.js](../tests/actor-animation.test.js) | 25 | 测试：actor-animation |
| [tests/actor-locomotion.test.js](../tests/actor-locomotion.test.js) | 17 | 测试：actor-locomotion |
| [tests/actor-model-scale.test.js](../tests/actor-model-scale.test.js) | 23 | 测试：actor-model-scale |
| [tests/atlas-database.test.js](../tests/atlas-database.test.js) | 24 | 测试：atlas-database |
| [tests/atlas-project.test.js](../tests/atlas-project.test.js) | 56 | 测试：atlas-project |
| [tests/automatic-generalization.test.js](../tests/automatic-generalization.test.js) | 121 | 测试：automatic-generalization |
| [tests/automatic-project-snapshot.test.js](../tests/automatic-project-snapshot.test.js) | 14 | 测试：automatic-project-snapshot |
| [tests/automatic-sampling.test.js](../tests/automatic-sampling.test.js) | 104 | 测试：automatic-sampling |
| [tests/automatic-v3.test.js](../tests/automatic-v3.test.js) | 129 | 测试：automatic-v3 |
| [tests/carla-templates.test.js](../tests/carla-templates.test.js) | 61 | 测试：carla-templates |
| [tests/checkpoint-retry.test.js](../tests/checkpoint-retry.test.js) | 20 | 测试：checkpoint-retry |
| [tests/ddt-standard-templates.test.js](../tests/ddt-standard-templates.test.js) | 33 | 测试：ddt-standard-templates |
| [tests/desktop-launcher.test.js](../tests/desktop-launcher.test.js) | 46 | 测试：desktop-launcher |
| [tests/driving-automation.test.js](../tests/driving-automation.test.js) | 28 | 测试：driving-automation |
| [tests/functional-capability-campaign.test.js](../tests/functional-capability-campaign.test.js) | 15 | 测试：functional-capability-campaign |
| [tests/functional-capability-traffic.test.js](../tests/functional-capability-traffic.test.js) | 80 | 测试：functional-capability-traffic |
| [tests/functional-catalogues.test.js](../tests/functional-catalogues.test.js) | 8 | 测试：functional-catalogues |
| [tests/functional-framework.test.js](../tests/functional-framework.test.js) | 17 | 测试：functional-framework |
| [tests/functional-reference-review.test.js](../tests/functional-reference-review.test.js) | 25 | 测试：functional-reference-review |
| [tests/functional-road-references.test.js](../tests/functional-road-references.test.js) | 18 | 测试：functional-road-references |
| [tests/functional-scenario-matrix.test.js](../tests/functional-scenario-matrix.test.js) | 40 | 测试：functional-scenario-matrix |
| [tests/furniture-assets.test.js](../tests/furniture-assets.test.js) | 47 | 测试：furniture-assets |
| [tests/furniture-ground.test.js](../tests/furniture-ground.test.js) | 25 | 测试：furniture-ground |
| [tests/generalization-analysis-client.test.js](../tests/generalization-analysis-client.test.js) | 17 | 测试：generalization-analysis-client |
| [tests/generalization-analysis-session.test.js](../tests/generalization-analysis-session.test.js) | 17 | 测试：generalization-analysis-session |
| [tests/generalization-budget.test.js](../tests/generalization-budget.test.js) | 30 | 测试：generalization-budget |
| [tests/generalization-results-channel.test.js](../tests/generalization-results-channel.test.js) | 19 | 测试：generalization-results-channel |
| [tests/generalization-results-snapshot.test.js](../tests/generalization-results-snapshot.test.js) | 39 | 测试：generalization-results-snapshot |
| [tests/generalization-run-cache.test.js](../tests/generalization-run-cache.test.js) | 52 | 测试：generalization-run-cache |
| [tests/generalization-storage.test.js](../tests/generalization-storage.test.js) | 17 | 测试：generalization-storage |
| [tests/generalization-tasks.test.js](../tests/generalization-tasks.test.js) | 72 | 测试：generalization-tasks |
| [tests/gis-alignment.test.js](../tests/gis-alignment.test.js) | 3 | 测试：gis-alignment |
| [tests/gis-catalog.test.js](../tests/gis-catalog.test.js) | 7 | 测试：gis-catalog |
| [tests/gis-features-tiles.test.js](../tests/gis-features-tiles.test.js) | 26 | 测试：gis-features-tiles |
| [tests/gis-regions.test.js](../tests/gis-regions.test.js) | 11 | 测试：gis-regions |
| [tests/junction-traffic-placement.test.js](../tests/junction-traffic-placement.test.js) | 42 | 测试：junction-traffic-placement |
| [tests/junction-traffic.test.js](../tests/junction-traffic.test.js) | 107 | 测试：junction-traffic |
| [tests/lane-arrows.test.js](../tests/lane-arrows.test.js) | 8 | 测试：lane-arrows |
| [tests/lane-location.test.js](../tests/lane-location.test.js) | 4 | 测试：lane-location |
| [tests/latest-refresh.test.js](../tests/latest-refresh.test.js) | 31 | 测试：latest-refresh |
| [tests/map-geolocation.test.js](../tests/map-geolocation.test.js) | 35 | 测试：map-geolocation |
| [tests/osm-junctions.test.js](../tests/osm-junctions.test.js) | 52 | 测试：osm-junctions |
| [tests/osm-region.test.js](../tests/osm-region.test.js) | 26 | 测试：osm-region |
| [tests/raster-cache.test.js](../tests/raster-cache.test.js) | 3 | 测试：raster-cache |
| [tests/raster-origin.test.js](../tests/raster-origin.test.js) | 4 | 测试：raster-origin |
| [tests/raster-range.test.js](../tests/raster-range.test.js) | 12 | 测试：raster-range |
| [tests/repository-policy.test.js](../tests/repository-policy.test.js) | 10 | 测试：repository-policy |
| [tests/road-feedback.test.js](../tests/road-feedback.test.js) | 15 | `fixture` |
| [tests/road-furniture.test.js](../tests/road-furniture.test.js) | 39 | 测试：road-furniture |
| [tests/road-mark-presets.test.js](../tests/road-mark-presets.test.js) | 19 | 测试：road-mark-presets |
| [tests/road-rule-execution.test.js](../tests/road-rule-execution.test.js) | 66 | 测试：road-rule-execution |
| [tests/road-rule-remaining.test.js](../tests/road-rule-remaining.test.js) | 56 | 测试：road-rule-remaining |
| [tests/road-rule-templates.test.js](../tests/road-rule-templates.test.js) | 84 | 测试：road-rule-templates |
| [tests/road-surface-coverage.test.js](../tests/road-surface-coverage.test.js) | 19 | 测试：road-surface-coverage |
| [tests/route-control-worker.test.js](../tests/route-control-worker.test.js) | 34 | 测试：route-control-worker |
| [tests/route-shape-edit.test.js](../tests/route-shape-edit.test.js) | 150 | 测试：route-shape-edit |
| [tests/route-speed.test.js](../tests/route-speed.test.js) | 16 | 测试：route-speed |
| [tests/route-vehicle.test.js](../tests/route-vehicle.test.js) | 24 | 测试：route-vehicle |
| [tests/runtime-info.test.js](../tests/runtime-info.test.js) | 48 | 测试：runtime-info |
| [tests/runtime-restart.test.js](../tests/runtime-restart.test.js) | 77 | 测试：runtime-restart |
| [tests/scenario-action-edit.test.js](../tests/scenario-action-edit.test.js) | 77 | 测试：scenario-action-edit |
| [tests/scenario-actor-pose.test.js](../tests/scenario-actor-pose.test.js) | 40 | 测试：scenario-actor-pose |
| [tests/scenario-archive-cursor.test.js](../tests/scenario-archive-cursor.test.js) | 15 | 测试：scenario-archive-cursor |
| [tests/scenario-archive-query.test.js](../tests/scenario-archive-query.test.js) | 8 | 测试：scenario-archive-query |
| [tests/scenario-archive-recovery.test.js](../tests/scenario-archive-recovery.test.js) | 41 | 测试：scenario-archive-recovery |
| [tests/scenario-asset-deletion.test.js](../tests/scenario-asset-deletion.test.js) | 3 | 测试：scenario-asset-deletion |
| [tests/scenario-asset-opening.test.js](../tests/scenario-asset-opening.test.js) | 12 | 测试：scenario-asset-opening |
| [tests/scenario-asset-summary.test.js](../tests/scenario-asset-summary.test.js) | 12 | 测试：scenario-asset-summary |
| [tests/scenario-asset-timeline.test.js](../tests/scenario-asset-timeline.test.js) | 123 | 测试：scenario-asset-timeline |
| [tests/scenario-braking-comparison.test.js](../tests/scenario-braking-comparison.test.js) | 88 | 测试：scenario-braking-comparison |
| [tests/scenario-braking-preview.test.js](../tests/scenario-braking-preview.test.js) | 27 | 测试：scenario-braking-preview |
| [tests/scenario-capacity.test.js](../tests/scenario-capacity.test.js) | 20 | 测试：scenario-capacity |
| [tests/scenario-child.test.js](../tests/scenario-child.test.js) | 69 | 测试：scenario-child |
| [tests/scenario-compile-recovery.test.js](../tests/scenario-compile-recovery.test.js) | 31 | 测试：scenario-compile-recovery |
| [tests/scenario-control-selection.test.js](../tests/scenario-control-selection.test.js) | 20 | 测试：scenario-control-selection |
| [tests/scenario-count-index.test.js](../tests/scenario-count-index.test.js) | 5 | 测试：scenario-count-index |
| [tests/scenario-dashboard-overview.test.js](../tests/scenario-dashboard-overview.test.js) | 5 | 测试：scenario-dashboard-overview |
| [tests/scenario-dependencies.test.js](../tests/scenario-dependencies.test.js) | 56 | 测试：scenario-dependencies |
| [tests/scenario-diagnostic-roads.test.js](../tests/scenario-diagnostic-roads.test.js) | 20 | 测试：scenario-diagnostic-roads |
| [tests/scenario-dimension-evidence.test.js](../tests/scenario-dimension-evidence.test.js) | 36 | 测试：scenario-dimension-evidence |
| [tests/scenario-display-units.test.js](../tests/scenario-display-units.test.js) | 40 | 测试：scenario-display-units |
| [tests/scenario-duration.test.js](../tests/scenario-duration.test.js) | 46 | 测试：scenario-duration |
| [tests/scenario-ego-local.test.js](../tests/scenario-ego-local.test.js) | 30 | 测试：scenario-ego-local |
| [tests/scenario-export-orientation.test.js](../tests/scenario-export-orientation.test.js) | 44 | 测试：scenario-export-orientation |
| [tests/scenario-free-route.test.js](../tests/scenario-free-route.test.js) | 40 | 测试：scenario-free-route |
| [tests/scenario-functional-suggestions.test.js](../tests/scenario-functional-suggestions.test.js) | 24 | 测试：scenario-functional-suggestions |
| [tests/scenario-generalization-admission.test.js](../tests/scenario-generalization-admission.test.js) | 108 | 测试：scenario-generalization-admission |
| [tests/scenario-generalization-analysis.test.js](../tests/scenario-generalization-analysis.test.js) | 126 | 测试：scenario-generalization-analysis |
| [tests/scenario-generalization-braking.test.js](../tests/scenario-generalization-braking.test.js) | 34 | 测试：scenario-generalization-braking |
| [tests/scenario-generalization-package.test.js](../tests/scenario-generalization-package.test.js) | 100 | 测试：scenario-generalization-package |
| [tests/scenario-generalization-review.test.js](../tests/scenario-generalization-review.test.js) | 16 | 测试：scenario-generalization-review |
| [tests/scenario-generalization-search.test.js](../tests/scenario-generalization-search.test.js) | 112 | 测试：scenario-generalization-search |
| [tests/scenario-generalization-source.test.js](../tests/scenario-generalization-source.test.js) | 15 | 测试：scenario-generalization-source |
| [tests/scenario-generalization.test.js](../tests/scenario-generalization.test.js) | 119 | 测试：scenario-generalization |
| [tests/scenario-grounding.test.js](../tests/scenario-grounding.test.js) | 34 | 测试：scenario-grounding |
| [tests/scenario-library-management.test.js](../tests/scenario-library-management.test.js) | 147 | 测试：scenario-library-management |
| [tests/scenario-library-upload.test.js](../tests/scenario-library-upload.test.js) | 26 | 测试：scenario-library-upload |
| [tests/scenario-library.test.js](../tests/scenario-library.test.js) | 76 | 测试：scenario-library |
| [tests/scenario-log.test.js](../tests/scenario-log.test.js) | 38 | 测试：scenario-log |
| [tests/scenario-low-speed-risk.test.js](../tests/scenario-low-speed-risk.test.js) | 13 | 测试：scenario-low-speed-risk |
| [tests/scenario-map-compatibility.test.js](../tests/scenario-map-compatibility.test.js) | 69 | 测试：scenario-map-compatibility |
| [tests/scenario-map-validation.test.js](../tests/scenario-map-validation.test.js) | 47 | 测试：scenario-map-validation |
| [tests/scenario-naming.test.js](../tests/scenario-naming.test.js) | 26 | 测试：scenario-naming |
| [tests/scenario-origin.test.js](../tests/scenario-origin.test.js) | 36 | 测试：scenario-origin |
| [tests/scenario-package.test.js](../tests/scenario-package.test.js) | 35 | 测试：scenario-package |
| [tests/scenario-parallel.test.js](../tests/scenario-parallel.test.js) | 18 | 测试：scenario-parallel |
| [tests/scenario-recording-template.test.js](../tests/scenario-recording-template.test.js) | 33 | 测试：scenario-recording-template |
| [tests/scenario-replay-inputs.test.js](../tests/scenario-replay-inputs.test.js) | 47 | 测试：scenario-replay-inputs |
| [tests/scenario-resources.test.js](../tests/scenario-resources.test.js) | 66 | 测试：scenario-resources |
| [tests/scenario-risk-baseline.test.js](../tests/scenario-risk-baseline.test.js) | 62 | 测试：scenario-risk-baseline |
| [tests/scenario-risk-diagnostic.test.js](../tests/scenario-risk-diagnostic.test.js) | 20 | 测试：scenario-risk-diagnostic |
| [tests/scenario-risk-presentation.test.js](../tests/scenario-risk-presentation.test.js) | 104 | 测试：scenario-risk-presentation |
| [tests/scenario-risk.test.js](../tests/scenario-risk.test.js) | 104 | 测试：scenario-risk |
| [tests/scenario-road-context.test.js](../tests/scenario-road-context.test.js) | 10 | 测试：scenario-road-context |
| [tests/scenario-road-fit.test.js](../tests/scenario-road-fit.test.js) | 148 | 测试：scenario-road-fit |
| [tests/scenario-security.test.js](../tests/scenario-security.test.js) | 22 | 测试：scenario-security |
| [tests/scenario-signal-timeline.test.js](../tests/scenario-signal-timeline.test.js) | 21 | 测试：scenario-signal-timeline |
| [tests/scenario-signal-timing.test.js](../tests/scenario-signal-timing.test.js) | 38 | 测试：scenario-signal-timing |
| [tests/scenario-termination-policy.test.js](../tests/scenario-termination-policy.test.js) | 58 | 测试：scenario-termination-policy |
| [tests/scenario-trajectory-delete.test.js](../tests/scenario-trajectory-delete.test.js) | 67 | 测试：scenario-trajectory-delete |
| [tests/scenario-trajectory-edit.test.js](../tests/scenario-trajectory-edit.test.js) | 126 | 测试：scenario-trajectory-edit |
| [tests/scenario-trajectory-generalization.test.js](../tests/scenario-trajectory-generalization.test.js) | 111 | 测试：scenario-trajectory-generalization |
| [tests/scenario-trajectory-insert.test.js](../tests/scenario-trajectory-insert.test.js) | 78 | 测试：scenario-trajectory-insert |
| [tests/scenario-trajectory-retime.test.js](../tests/scenario-trajectory-retime.test.js) | 126 | 测试：scenario-trajectory-retime |
| [tests/scenario-trajectory-surface.test.js](../tests/scenario-trajectory-surface.test.js) | 26 | 测试：scenario-trajectory-surface |
| [tests/scenario-workflow.test.js](../tests/scenario-workflow.test.js) | 18 | 测试：scenario-workflow |
| [tests/scenario-xml-namespaces.test.js](../tests/scenario-xml-namespaces.test.js) | 54 | 测试：scenario-xml-namespaces |
| [tests/scenario.test.js](../tests/scenario.test.js) | 44 | 测试：scenario |
| [tests/server.test.js](../tests/server.test.js) | 29 | 测试：server |
| [tests/source-template-expansion.test.js](../tests/source-template-expansion.test.js) | 69 | 测试：source-template-expansion |
| [tests/source-templates.test.js](../tests/source-templates.test.js) | 44 | 测试：source-templates |
| [tests/storage-directory-picker.test.js](../tests/storage-directory-picker.test.js) | 46 | 测试：storage-directory-picker |
| [tests/storage-location.test.js](../tests/storage-location.test.js) | 48 | 测试：storage-location |
| [tests/storage-migration.test.js](../tests/storage-migration.test.js) | 38 | 测试：storage-migration |
| [tests/structure-template.test.js](../tests/structure-template.test.js) | 18 | 测试：structure-template |
| [tests/traffic-light-state.test.js](../tests/traffic-light-state.test.js) | 40 | 测试：traffic-light-state |
| [tests/traffic-signs.test.js](../tests/traffic-signs.test.js) | 42 | 测试：traffic-signs |
| [tests/vegetation-layout.test.js](../tests/vegetation-layout.test.js) | 12 | 测试：vegetation-layout |
| [tests/vehicle-preview-lighting.test.js](../tests/vehicle-preview-lighting.test.js) | 25 | 测试：vehicle-preview-lighting |
| [tests/viewer-building-ground.test.js](../tests/viewer-building-ground.test.js) | 16 | 测试：viewer-building-ground |
| [tests/viewer-connect.test.js](../tests/viewer-connect.test.js) | 37 | 测试：viewer-connect |
| [tests/viewer-delete.test.js](../tests/viewer-delete.test.js) | 23 | 测试：viewer-delete |
| [tests/viewer-design.test.js](../tests/viewer-design.test.js) | 63 | 测试：viewer-design |
| [tests/viewer-detail.test.js](../tests/viewer-detail.test.js) | 5 | 测试：viewer-detail |
| [tests/viewer-environment.test.js](../tests/viewer-environment.test.js) | 22 | 测试：viewer-environment |
| [tests/viewer-inspection.test.js](../tests/viewer-inspection.test.js) | 13 | 测试：viewer-inspection |
| [tests/viewer-junction-connect.test.js](../tests/viewer-junction-connect.test.js) | 14 | 测试：viewer-junction-connect |
| [tests/viewer-junction-context.test.js](../tests/viewer-junction-context.test.js) | 37 | 测试：viewer-junction-context |
| [tests/viewer-junction.test.js](../tests/viewer-junction.test.js) | 23 | 测试：viewer-junction |
| [tests/viewer-lod-cache.test.js](../tests/viewer-lod-cache.test.js) | 8 | 测试：viewer-lod-cache |
| [tests/viewer-map.test.js](../tests/viewer-map.test.js) | 85 | 测试：viewer-map |
| [tests/viewer-move.test.js](../tests/viewer-move.test.js) | 18 | 测试：viewer-move |
| [tests/viewer-optimize.test.js](../tests/viewer-optimize.test.js) | 71 | 测试：viewer-optimize |
| [tests/viewer-road-index.test.js](../tests/viewer-road-index.test.js) | 26 | 测试：viewer-road-index |
| [tests/viewer-roundabout.test.js](../tests/viewer-roundabout.test.js) | 52 | 测试：viewer-roundabout |
| [tests/viewer-route-repair.test.js](../tests/viewer-route-repair.test.js) | 117 | 测试：viewer-route-repair |
| [tests/viewer-route.test.js](../tests/viewer-route.test.js) | 48 | 测试：viewer-route |
| [tests/viewer-shape-directions.test.js](../tests/viewer-shape-directions.test.js) | 67 | 测试：viewer-shape-directions |
| [tests/viewer-shape-extend.test.js](../tests/viewer-shape-extend.test.js) | 85 | 测试：viewer-shape-extend |
| [tests/viewer-shape-smooth.test.js](../tests/viewer-shape-smooth.test.js) | 83 | 测试：viewer-shape-smooth |
| [tests/viewer-shape.test.js](../tests/viewer-shape.test.js) | 46 | 测试：viewer-shape |
| [tests/viewer-single-side.test.js](../tests/viewer-single-side.test.js) | 30 | 测试：viewer-single-side |
| [tests/xml-format.test.js](../tests/xml-format.test.js) | 23 | 测试：xml-format |
| [tests/xml-lite.test.js](../tests/xml-lite.test.js) | 44 | 测试：xml-lite |

## 文档导航

日期型文档反映对应阶段，部分含历史限制和验证记录；运行状态以当前进程和实际数据为准。根 README 为启动入口，产品、部署和专题说明各有职责。

| 文档 | 首个标题 |
| --- | --- |
| [actor-asset-research.md](actor-asset-research.md) | 参与者资产调研与 V3 修正记录 |
| [backend-activation-2026-11-03.md](backend-activation-2026-11-03.md) | 后台启用与遗留项检查（2026-11-03） |
| [cleanup-audit-2026-10-15.md](cleanup-audit-2026-10-15.md) | 工程精简审计 |
| [controller-recording-template.md](controller-recording-template.md) | Controller recording templates |
| [deployment-windows.md](deployment-windows.md) | 从 GitHub 拉取并在另一台设备部署 |
| [dynamic-scenarios.md](dynamic-scenarios.md) | Dynamic scene import and adaptation |
| [environment-asset-review.md](environment-asset-review.md) | 街景素材筛选记录 |
| [functional-capability-campaign-2026-11-15.md](functional-capability-campaign-2026-11-15.md) | 功能能力输入补齐与三类具体场景：阶段验收（2026-11-16） |
| [functional-capability-checklist-2026-11-15.md](functional-capability-checklist-2026-11-15.md) | 231项建议能力的场景输入核对清单 |
| [functional-framework-and-generation-2026-11-14.md](functional-framework-and-generation-2026-11-14.md) | 新版功能单元、产品与模板关联设计及生成进展 |
| [functional-generalization-design.md](functional-generalization-design.md) | 功能单元驱动的自动泛化：流程及页面设计 |
| [functional-scenario-matrix-2026-11-14.md](functional-scenario-matrix-2026-11-14.md) | 功能场景矩阵扩充与校核报告 |
| [functional-semantic-audit-2026-11-15.md](functional-semantic-audit-2026-11-15.md) | 新增功能场景模板逐项复核与修复报告 |
| [functional-standard-templates-2026-11-13.md](functional-standard-templates-2026-11-13.md) | 送审稿功能场景模板入库与验证报告 |
| [generalization-results.md](generalization-results.md) | Generalization result details |
| [junction-traffic.md](junction-traffic.md) | 路口交通信号配置 |
| [lane-location.md](lane-location.md) | 道路配置双向定位 |
| [large-map-loading.md](large-map-loading.md) | Large-map loading diagnosis |
| [library-persistence-audit-2026-11-12.md](library-persistence-audit-2026-11-12.md) | 分类、持久化与回放交互校验 |
| [local-database-2026-11-01.md](local-database-2026-11-01.md) | 本地数据库、归档操作与命名（2026-11-01） |
| [map-geolocation.md](map-geolocation.md) | 整张地图地理定位 |
| [optimization-cycle-2026-10-29.md](optimization-cycle-2026-10-29.md) | Project optimization cycle — 2026-10-29 |
| [optimization-implementation-2026-10-30.md](optimization-implementation-2026-10-30.md) | Project optimization delivery - 2026-10-30 |
| [optimization-plan-2026-10-27.md](optimization-plan-2026-10-27.md) | 后续优化方案与批准范围 |
| [osm-lanes-junctions.md](osm-lanes-junctions.md) | OSM lane and junction conversion |
| [product-manual.md](product-manual.md) | OpenDRIVE Atlas 产品手册 |
| [project-analysis.md](project-analysis.md) | OpenDRIVE Atlas 项目全景解析 |
| [project-audit-2026-11-05.md](project-audit-2026-11-05.md) | 项目校验与轨迹泛化修复 |
| [project-versions-and-tasks.md](project-versions-and-tasks.md) | Project versions and persistent tasks |
| [risk-diagnostics-and-result-storage.md](risk-diagnostics-and-result-storage.md) | 风险回放诊断与本机结果存档 |
| [road-rule-execution-repair-2026-11-12.md](road-rule-execution-repair-2026-11-12.md) | 34 项道路通行规则参考模板执行修复与验收记录 |
| [road-rule-live-verification-2026-11-12.md](road-rule-live-verification-2026-11-12.md) | 3100 场景库本地状态复测 |
| [road-rule-reference-audit-2026-11-12.md](road-rule-reference-audit-2026-11-12.md) | 道路通行规定场景：资料关联与模板对照记录 |
| [road-rule-remaining77-review-2026-11-12.md](road-rule-remaining77-review-2026-11-12.md) | 剩余 77 项道路通行规定参考模板检查与修复 |
| [route-connection-repair-test-report-2026-10-15.md](route-connection-repair-test-report-2026-10-15.md) | 连接问题逐项修复测试报告 |
| [route-connection-repair.md](route-connection-repair.md) | 连接问题逐项修复 |
| [route-planning.md](route-planning.md) | Lane route planning |
| [scenario-dependency-import.md](scenario-dependency-import.md) | XOSC 依赖自动读取 |
| [scenario-generalization.md](scenario-generalization.md) | Scenario parameter generalization |
| [scenario-library.md](scenario-library.md) | Scenario library |
| [scenario-speed-units.md](scenario-speed-units.md) | 场景速度单位 |
| [scenario-validation-2026-10-16.md](scenario-validation-2026-10-16.md) | OpenSCENARIO 批量验证报告 |
| [structure-templates.md](structure-templates.md) | Source structure templates |
| [task-center-and-count-index.md](task-center-and-count-index.md) | 持久任务中心与模板数量索引 |
| [task-lifecycle-audit-2026-11-13.md](task-lifecycle-audit-2026-11-13.md) | 自动泛化与持久任务生命周期实测 |
| [template-overview-layout.md](template-overview-layout.md) | 模板详情概览布局 |
| [test-report-2026-10-15.md](test-report-2026-10-15.md) | 工程精简测试报告 |
| [test-report-2026-10-16.md](test-report-2026-10-16.md) | OpenDRIVE Atlas 改造测试报告 |
| [test-report-2026-10-17.md](test-report-2026-10-17.md) | OpenDRIVE Atlas 测试报告 |
| [test-report-2026-10-18-feedback.md](test-report-2026-10-18-feedback.md) | 交互反馈修复与验证 |
| [test-report-2026-10-18-route-controls.md](test-report-2026-10-18-route-controls.md) | 路线控制点与 localhost:3100 启用验收 |
| [test-report-2026-10-18.md](test-report-2026-10-18.md) | OpenDRIVE Atlas 场景编辑验证记录 |
| [test-report-2026-10-19-control-selection.md](test-report-2026-10-19-control-selection.md) | 目标轨迹控制点选择与删除 |
| [test-report-2026-10-19-free-route.md](test-report-2026-10-19-free-route.md) | 自由路线控制点与目标轨迹路面约束验证 |
| [test-report-2026-10-19-route-list.md](test-report-2026-10-19-route-list.md) | 路线控制点列表验证 |
| [test-report-2026-10-19-route-visibility.md](test-report-2026-10-19-route-visibility.md) | 结束控制点编辑后的路线显示修复 |
| [test-report-2026-10-19-trajectory-compact.md](test-report-2026-10-19-trajectory-compact.md) | 目标轨迹编辑紧凑布局验证 |
| [test-report-2026-10-20-generalization.md](test-report-2026-10-20-generalization.md) | 参数泛化验证记录 |
| [test-report-2026-10-20-template-expansion.md](test-report-2026-10-20-template-expansion.md) | 模板悬浮预览与重庆源结构扩充验证 |
| [test-report-2026-10-20-trajectory-add.md](test-report-2026-10-20-trajectory-add.md) | 动态目标轨迹增点模式验证 |
| [test-report-2026-10-21-editing.md](test-report-2026-10-21-editing.md) | 场景与道路编辑验证记录 |
| [test-report-2026-10-21-endpoint-lights.md](test-report-2026-10-21-endpoint-lights.md) | 控制点分组、端点延长与车辆灯光验证记录 |
| [test-report-2026-10-21-point-rotation.md](test-report-2026-10-21-point-rotation.md) | 道路控制点朝向编辑验证记录 |
| [test-report-2026-10-22-generalization-qualified.md](test-report-2026-10-22-generalization-qualified.md) | 泛化目标准入、后台计算与紧凑列表验证记录 |
| [test-report-2026-10-25-generalization-repair.md](test-report-2026-10-25-generalization-repair.md) | Generalization repair, feedback search and manual review |
| [test-report-2026-10-26-dual-braking.md](test-report-2026-10-26-dual-braking.md) | 双制动规则实现与验证 |
| [test-report-2026-10-26-generalization-evaluation.md](test-report-2026-10-26-generalization-evaluation.md) | Generalization evaluation presentation and road warnings |
| [test-report-2026-10-26-generalization-results.md](test-report-2026-10-26-generalization-results.md) | Generalization result-details verification |
| [test-report-2026-10-26-preview-baseline.md](test-report-2026-10-26-preview-baseline.md) | 适配结果复用与不减速碰撞基准修复 |
| [test-report-2026-10-27-background.md](test-report-2026-10-27-background.md) | 泛化后台执行验证记录 |
| [test-report-2026-10-27-braking-playback.md](test-report-2026-10-27-braking-playback.md) | 提前 2 秒全力制动观察预览 |
| [test-report-2026-10-27-combination-coverage.md](test-report-2026-10-27-combination-coverage.md) | 标称泛化组合覆盖与数量约束验证 |
| [test-report-2026-10-27-common-generalization-evaluation.md](test-report-2026-10-27-common-generalization-evaluation.md) | 三类场景自动适配与统一双制动评估 |
| [test-report-2026-10-27-dimension-evidence.md](test-report-2026-10-27-dimension-evidence.md) | 泛化维度 XOSC 来源说明验证 |
| [test-report-2026-10-28-aggregate-analysis.md](test-report-2026-10-28-aggregate-analysis.md) | All-cohort result analysis verification — 2026-10-28 |
| [test-report-2026-10-28-diagnostic-layout.md](test-report-2026-10-28-diagnostic-layout.md) | Single-page risk diagnosis — 2026-10-28 |
| [test-report-2026-10-28-generalization-type-tabs.md](test-report-2026-10-28-generalization-type-tabs.md) | Generalization type tabs and layout — 2026-10-28 |
| [test-report-2026-10-28-progress-audit.md](test-report-2026-10-28-progress-audit.md) | Development and verification completion audit — 2026-10-28 |
| [test-report-2026-10-28-scalable-generalization.md](test-report-2026-10-28-scalable-generalization.md) | Scalable generalization verification — 2026-10-28 |
| [test-report-2026-10-28-scenario-editor-controls.md](test-report-2026-10-28-scenario-editor-controls.md) | Scenario editor export and mode controls — 2026-10-28 |
| [test-report-2026-10-28-scenario-library-management.md](test-report-2026-10-28-scenario-library-management.md) | Scenario-library management verification — 2026-10-28 |
| [test-report-2026-10-28-scenario-library-upload.md](test-report-2026-10-28-scenario-library-upload.md) | External scenario-template addition — 2026-10-28 |
| [test-report-2026-10-28-scenario-library.md](test-report-2026-10-28-scenario-library.md) | Scenario library verification — 2026-10-28 |
| [test-report-2026-10-28-sequential-source.md](test-report-2026-10-28-sequential-source.md) | Sequential editing and generalization — 2026-10-28 |
| [test-report-2026-10-28-template-assets.md](test-report-2026-10-28-template-assets.md) | Template-scoped scenario archive validation — 2026-10-28 |
| [test-report-2026-10-28-unified-headers.md](test-report-2026-10-28-unified-headers.md) | Unified Atlas headers — 2026-10-28 |
| [test-report-2026-10-29-library-dashboard.md](test-report-2026-10-29-library-dashboard.md) | Library cards and compact inventory dashboard — 2026-10-29 |
| [test-report-2026-10-29-library-management.md](test-report-2026-10-29-library-management.md) | 场景库手动管理验证记录 · 2026-10-29 |
| [test-report-2026-10-30-archive-recovery.md](test-report-2026-10-30-archive-recovery.md) | 场景库归档补算交付与验证 |
| [test-report-2026-10-30-project-tasks.md](test-report-2026-10-30-project-tasks.md) | Project versions and persistent tasks verification — 2026-10-30 |
| [test-report-2026-10-31-header-refinement.md](test-report-2026-10-31-header-refinement.md) | Header and close-control refinement — 2026-10-31 |
| [ui-guidelines.md](ui-guidelines.md) | Atlas subfunction UI guidelines |
| [VALIDATION.md](VALIDATION.md) | 独立版交付验证（2026-09-16） |
| [viewer-incremental-environment.md](viewer-incremental-environment.md) | Incremental editing and environment presets |
| [viewer-traffic-assets.md](viewer-traffic-assets.md) | Curated traffic assets |
| [work-audit-2026-09-16.md](work-audit-2026-09-16.md) | 工作遗留核查（2026-09-16） |
| [work-audit-2026-09-20.md](work-audit-2026-09-20.md) | GIS 遗留更新（2026-09-20） |
| [work-audit-2026-10-26.md](work-audit-2026-10-26.md) | 历史任务完成情况核查 |
| [work-audit-2026-10-27.md](work-audit-2026-10-27.md) | 开发进展复核与冒烟测试 |

## 高复用模块

以下被引用文件数包含测试和脚本，仅描述静态依赖关系。

| 模块 | 被引用文件数 |
| --- | ---: |
| [src/domain/xml-lite.js](../src/domain/xml-lite.js) | 138 |
| [src/domain/viewer-map.js](../src/domain/viewer-map.js) | 73 |
| [src/domain/scenario-import.js](../src/domain/scenario-import.js) | 35 |
| [src/domain/geometry.js](../src/domain/geometry.js) | 34 |
| [src/domain/scenario-generalization.js](../src/domain/scenario-generalization.js) | 23 |
| [src/domain/viewer-delete.js](../src/domain/viewer-delete.js) | 22 |
| [src/domain/scenario-export.js](../src/domain/scenario-export.js) | 21 |
| [src/domain/road-furniture.js](../src/domain/road-furniture.js) | 19 |
| [src/domain/scenario-risk.js](../src/domain/scenario-risk.js) | 18 |
| [src/server.js](../src/server.js) | 18 |
| [src/domain/scenario-road-fit-lanes.js](../src/domain/scenario-road-fit-lanes.js) | 17 |
| [src/domain/scenario-braking-comparison.js](../src/domain/scenario-braking-comparison.js) | 15 |
| [src/domain/viewer-route.js](../src/domain/viewer-route.js) | 14 |
| [src/domain/scenario-display-units.js](../src/domain/scenario-display-units.js) | 14 |
| [src/web/scenario-library-data.js](../src/web/scenario-library-data.js) | 13 |

## 优化轮次补充（2026-11-16）

上方 558 文件表是初次盘点快照。本轮新增或调整入口如下，初始 JSON 清单保留原时点，不作为最终程序包的哈希清单；最终身份使用 atlas-baseline.json。

| 文件 | 职责 |
| --- | --- |
| [deployment-library.mjs](../scripts/deployment-library.mjs) | 六份静态索引及引用资源校验 |
| [project-baseline.mjs](../scripts/project-baseline.mjs) | 受控工作树快照、容量预检、全文件身份和验包 |
| [verify-storage-recovery.mjs](../scripts/verify-storage-recovery.mjs) | 隔离版本／资源／归档／任务恢复演练 |
| [benchmark-atlas.mjs](../scripts/benchmark-atlas.mjs) | 可重复地图解析及采样基线 |
| [scenario-run-cache.js](../src/domain/scenario-run-cache.js) | 浏览器与 Node 共用的纯轨迹缓存；原 web 路径保留兼容导出 |
| [task-recovery-guidance.js](../src/domain/task-recovery-guidance.js) | 解释任务恢复操作的只读提示 |
| [deployment-library.test.js](../tests/deployment-library.test.js) | 补充索引、缺失、篡改、路径及参考条目兼容验证 |
| [project-baseline.test.js](../tests/project-baseline.test.js) | 快照完整性、排除规则与联接物化验证 |
| [task-recovery-guidance.test.js](../tests/task-recovery-guidance.test.js) | 恢复提示与共享缓存兼容性 |
| [test-discovery.test.js](../tests/test-discovery.test.js) | 根测试入口不执行快照中的测试 |

当前统计和状态契约见 [开发契约](development-contracts.md)，实施与验证范围见 [优化汇总](optimization-results-2026-11-16.md)。
