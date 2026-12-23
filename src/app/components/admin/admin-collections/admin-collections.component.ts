// Copyright 2022 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import {
  animate,
  state,
  style,
  transition,
  trigger,
} from '@angular/animations';
import {
  Component,
  OnDestroy,
  AfterViewInit,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import {
  UntypedFormControl,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import {
  MatTableDataSource,
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow,
} from '@angular/material/table';
import {
  Collection,
  SystemPermission,
} from 'src/app/generated/api/model/models';
import { CollectionDataService } from 'src/app/data/collection/collection-data.service';
import { CollectionQuery } from 'src/app/data/collection/collection.query';
import {
  ComnSettingsService,
  CrucibleDialogService,
} from '@cmusei/crucible-common';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';
import { AdminCollectionEditDialogComponent } from 'src/app/components/admin/admin-collection-edit-dialog/admin-collection-edit-dialog.component';
import { PermissionDataService } from 'src/app/data/permission/permission-data.service';
import { MatIcon } from '@angular/material/icon';
import { DatePipe } from '@angular/common';
import { MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIconButton } from '@angular/material/button';
import {
  MatExpansionPanel,
  MatExpansionPanelHeader,
} from '@angular/material/expansion';
import { AdminCardsComponent } from '../admin-cards/admin-cards.component';
import { AdminArticlesComponent } from '../admin-articles/admin-articles.component';
import { CollectionMembershipsComponent } from '../../collections/collection-memberships/collection-memberships/collection-memberships.component';
import { MatCard } from '@angular/material/card';
import { MatProgressSpinner } from '@angular/material/progress-spinner';

@Component({
  selector: 'app-admin-collections',
  templateUrl: './admin-collections.component.html',
  styleUrls: ['./admin-collections.component.scss'],
  animations: [
    trigger('detailExpand', [
      state('collapsed', style({ height: '0px', minHeight: '0' })),
      state('expanded', style({ height: '*' })),
      transition(
        'expanded <=> collapsed',
        animate('225ms cubic-bezier(0.4, 0.0, 0.2, 1)'),
      ),
    ]),
  ],
  imports: [
    MatIcon,
    MatFormField,
    MatInput,
    FormsModule,
    ReactiveFormsModule,
    MatIconButton,
    MatSuffix,
    MatPaginator,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatSortHeader,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    AdminCardsComponent,
    AdminArticlesComponent,
    CollectionMembershipsComponent,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatCard,
    MatProgressSpinner,
    DatePipe,
  ],
})
export class AdminCollectionsComponent implements OnDestroy, AfterViewInit {
  private settingsService = inject(ComnSettingsService);
  private dialog = inject(MatDialog);
  private crucibleDialog = inject(CrucibleDialogService);
  private collectionDataService = inject(CollectionDataService);
  private collectionQuery = inject(CollectionQuery);
  private permissionDataService = inject(PermissionDataService);

  collectionList: Collection[] = [];
  isLoading = false;
  editCollection: Collection = {};
  expandedCollectionId: string | null = null;
  displayedColumns: string[] = [
    'actions',
    'name',
    'description',
    'dateCreated',
  ];
  dataSource = new MatTableDataSource<Collection>();
  filterControl = new UntypedFormControl();
  filterString = '';
  private unsubscribe$ = new Subject();
  isBusy = false;
  readonly jsonInput = viewChild<ElementRef<HTMLInputElement>>('jsonInput');
  readonly matSort = viewChild(MatSort);
  readonly paginator = viewChild(MatPaginator);

  constructor() {
    this.dataSource.filterPredicate = (
      collection: Collection,
      filter: string,
    ) =>
      !filter ||
      collection.name?.toLowerCase().includes(filter) ||
      collection.description?.toLowerCase().includes(filter);

    this.collectionQuery
      .selectAll()
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((collections) => {
        this.collectionList = [];
        collections.forEach((collection) => {
          this.collectionList.push({ ...collection });
          if (collection.id === this.editCollection.id) {
            this.editCollection = { ...collection };
          }
        });
        this.showCollections();
        this.permissionDataService
          .loadCollectionPermissions()
          .pipe(takeUntil(this.unsubscribe$))
          .subscribe(() => this.showCollections());
      });
    // Collections are already loaded by AdminContainerComponent, which is the
    // only route that ever mounts this component; loading them again here
    // just duplicated the GET and fed the loadMine()/load() race.
    this.filterControl.valueChanges
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((term) => {
        this.filterString = term ? term.trim().toLowerCase() : '';
        this.dataSource.filter = this.filterString;
      });
    this.collectionQuery
      .selectLoading()
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe((isLoading) => {
        this.isBusy = isLoading;
      });
  }

  ngAfterViewInit() {
    this.dataSource.sort = this.matSort();
    this.dataSource.paginator = this.paginator();
    this.dataSource.sortingDataAccessor = (
      collection: Collection,
      sortHeaderId: string,
    ) => {
      if (sortHeaderId === 'dateCreated') {
        const d =
          collection.dateCreated instanceof Date
            ? collection.dateCreated
            : new Date(collection.dateCreated as any);
        return d.getTime();
      }
      return (collection as any)[sortHeaderId];
    };
  }

  // A shared exhibit also lists its collection, by name only, for the Exhibits
  // section. There is nothing to open or change on it here.
  private showCollections() {
    this.dataSource.data = this.collectionList.filter((collection) =>
      this.permissionDataService.canViewCollection(collection.id),
    );
  }

  canCreateCollections(): boolean {
    return this.permissionDataService.hasPermission(
      SystemPermission.CreateCollections,
    );
  }

  addOrEditCollection(collection: Collection) {
    if (!collection) {
      collection = {
        name: '',
        description: '',
      };
    } else {
      collection = { ...collection };
    }
    const dialogRef = this.dialog.open(AdminCollectionEditDialogComponent, {
      width: '480px',
      data: {
        collection: collection,
      },
    });
    dialogRef.componentInstance.editComplete.subscribe((result) => {
      if (result.saveChanges && result.collection) {
        this.saveCollection(result.collection);
      }
      dialogRef.close();
    });
  }

  trackByFn(index: number, item: Collection) {
    return item.id;
  }

  toggleExpand(collectionId: string) {
    this.expandedCollectionId =
      this.expandedCollectionId === collectionId ? null : collectionId;
    this.collectionDataService.setActive(this.expandedCollectionId || '');
  }

  canEditCollection(collectionId: string): boolean {
    return this.permissionDataService.canEditCollection(collectionId);
  }

  canManageCollection(collectionId: string): boolean {
    return this.permissionDataService.canManageCollection(collectionId);
  }

  saveCollection(collection: Collection) {
    if (collection.id) {
      this.collectionDataService.updateCollection(collection);
    } else {
      this.collectionDataService.add(collection);
    }
  }

  deleteCollection(collection: Collection): void {
    this.crucibleDialog
      .confirm({
        title: 'Delete Collection',
        message:
          'Are you sure that you want to delete ' + collection.name + '?',
        confirmText: 'Delete',
        cancelText: 'Cancel',
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.collectionDataService.delete(collection.id);
        }
      });
  }

  clearFilter() {
    this.filterControl.setValue('');
  }

  copyCollection(id: string): void {
    this.collectionDataService.copy(id);
  }

  downloadCollection(collection: Collection) {
    this.isBusy = true;
    this.collectionDataService.downloadJson(collection.id).subscribe(
      (data) => {
        const url = window.URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.download = collection.name + '-collection.json';
        link.click();
        this.isBusy = false;
      },
      (err) => {
        this.isBusy = false;
        window.alert('Error downloading file');
      },
      () => {
        this.isBusy = false;
      },
    );
  }

  selectFile(e) {
    const file = e.target.files[0];
    if (!file) {
      this.isBusy = false;
      return;
    }
    this.isBusy = true;
    this.collectionDataService.uploadJson(file);
    this.jsonInput().nativeElement.value = null;
  }

  ngOnDestroy() {
    this.unsubscribe$.next(null);
    this.unsubscribe$.complete();
  }
}
