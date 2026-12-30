<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { copyWorkspaceOptions, mountWorkspace, type MountedWorkspace } from "../update.js";
  import type { WorkspaceProps } from "./index.js";

  let {
    class: className,
    style,
    onready,
    workspace = $bindable(),
    ...options
  }: WorkspaceProps = $props();

  let container: HTMLDivElement;
  let mounted: MountedWorkspace;

  onMount(() => {
    mounted = mountWorkspace(container, copyWorkspaceOptions(options), (created) => {
      workspace = created;
      onready?.(created);
    });
    return () => mounted.destroy();
  });

  $effect(() => {
    const next = copyWorkspaceOptions(options);
    untrack(() => mounted.update(next));
  });
</script>

<div bind:this={container} class={className} {style}></div>
